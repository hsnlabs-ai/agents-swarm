import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CircuitBreakerState,
  GardenRecord,
  HiveSnapshot,
  HiveWsEvent,
  QueenTerminalReply,
  ScoutProfileResponse,
  ScoutRecord,
  ScoutState,
  WorkLogEntry,
} from "../types/hive";

const INITIAL_SNAPSHOT: HiveSnapshot = {
  target_active_scouts: 5,
  circuit_breaker_state: "CLOSED",
  scouts: [],
  missions: [],
  gardens: [],
  recent_turns: [],
  work_log: [],
};

export function useHiveSocket() {
  const [snapshot, setSnapshot] = useState<HiveSnapshot>(INITIAL_SNAPSHOT);
  const [connected, setConnected] = useState<boolean>(false);
  const [appVersion, setAppVersion] = useState<string>("1.1.0");
  const [gitSha, setGitSha] = useState<string | null>(null);
  const [moduleVersions, setModuleVersions] = useState<
    Record<string, { version: string; label: string; updated_at?: string }>
  >({});
  const initialBuildIdRef = useRef<string | null>(null);
  const reloadingRef = useRef<boolean>(false);

  const checkBuildVersion = useCallback(async (headerBuildId?: string | null) => {
    if (reloadingRef.current) return;
    let remoteBuildId = headerBuildId || null;
    if (!remoteBuildId) {
      try {
        const resVer = await fetch(`/api/version?_t=${Date.now()}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        });
        if (resVer.ok) {
          const verData = (await resVer.json()) as {
            version?: string;
            git_sha?: string | null;
            build_id?: string;
            modules?: Record<
              string,
              { version: string; label: string; updated_at?: string }
            >;
          };
          if (verData.version) setAppVersion(verData.version);
          if (verData.git_sha !== undefined) setGitSha(verData.git_sha);
          if (verData.modules) setModuleVersions(verData.modules);
          remoteBuildId = verData.build_id || resVer.headers.get("X-Hive-Build-Id");
        }
      } catch {
        // Ignore transient offline while backend restarts
      }
    }
    if (!remoteBuildId) return;
    if (!initialBuildIdRef.current) {
      initialBuildIdRef.current = remoteBuildId;
      return;
    }
    if (initialBuildIdRef.current !== remoteBuildId) {
      reloadingRef.current = true;
      try {
        if ("caches" in window) {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((k) => window.caches.delete(k)));
        }
      } catch {
        // Ignore CacheStorage cleanup errors
      }
      window.location.reload();
    }
  }, []);

  const fetchSnapshot = useCallback(
    async (forceSync = false) => {
      try {
        const ts = Date.now();
        const noStoreInit: RequestInit = {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        };
        const snapUrl = `/api/hive/snapshot?_t=${ts}${
          forceSync ? "&force_sync=1" : ""
        }`;
        const resSnap = await fetch(snapUrl, noStoreInit);
        if (resSnap.ok) {
          void checkBuildVersion(resSnap.headers.get("X-Hive-Build-Id"));
          const data = (await resSnap.json()) as HiveSnapshot;
          setSnapshot(data);
        }
      } catch {
        // Offline / dev fallback
      }
    },
    [checkBuildVersion]
  );

  useEffect(() => {
    void fetchSnapshot(true);
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams(window.location.search);
    const apiKey =
      params.get("api_key") ||
      params.get("hive_api_key") ||
      window.localStorage.getItem("hive_api_key") ||
      "";
    const wsUrl = apiKey.trim()
      ? `${proto}//${window.location.host}/ws/hive?api_key=${encodeURIComponent(apiKey.trim())}`
      : `${proto}//${window.location.host}/ws/hive`;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;
    let hasConnectedOnce = false;

    const connectWs = () => {
      if (unmounted) return;
      try {
        socket = new WebSocket(wsUrl);
        socket.onopen = () => {
          if (unmounted) return;
          setConnected(true);
          if (hasConnectedOnce) {
            void checkBuildVersion();
            void fetchSnapshot(true);
          }
          hasConnectedOnce = true;
        };
        socket.onclose = () => {
          if (unmounted) return;
          setConnected(false);
          if (reconnectTimer !== null) {
            window.clearTimeout(reconnectTimer);
          }
          reconnectTimer = window.setTimeout(connectWs, 1500);
        };
        socket.onmessage = (ev: MessageEvent<string>) => {
          try {
            const event = JSON.parse(ev.data) as HiveWsEvent;
            if (event.type === "SNAPSHOT_SYNC") {
              setSnapshot(event.payload as unknown as HiveSnapshot);
            } else if (event.type === "SCOUT_STATE_CHANGED") {
              const updatedScout = event.payload as unknown as ScoutRecord;
              setSnapshot((prev) => {
                const exists = prev.scouts.some(
                  (s) => s.scout_id === updatedScout.scout_id
                );
                const nextScouts = exists
                  ? prev.scouts.map((s) =>
                      s.scout_id === updatedScout.scout_id ? updatedScout : s
                    )
                  : [...prev.scouts, updatedScout];
                return { ...prev, scouts: nextScouts };
              });
            } else if (event.type === "WORK_LOG_APPENDED") {
              const entry = event.payload as unknown as WorkLogEntry;
              setSnapshot((prev) => ({
                ...prev,
                work_log: [entry, ...prev.work_log].slice(0, 100),
              }));
            } else if (event.type === "CIRCUIT_BREAKER_CHANGED") {
              const cbState = event.payload
                .circuit_breaker_state as CircuitBreakerState;
              setSnapshot((prev) => ({
                ...prev,
                circuit_breaker_state: cbState,
              }));
            }
          } catch {
            // Ignore malformed WS frames
          }
        };
      } catch {
        setConnected(false);
        reconnectTimer = window.setTimeout(connectWs, 1500);
      }
    };

    void checkBuildVersion();
    connectWs();

    const handleFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checkBuildVersion();
        void fetchSnapshot(false);
      }
    };
    window.addEventListener("focus", handleFocusOrVisible);
    document.addEventListener("visibilitychange", handleFocusOrVisible);

    const versionPoll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkBuildVersion();
      }
    }, 10000);

    return () => {
      unmounted = true;
      window.removeEventListener("focus", handleFocusOrVisible);
      document.removeEventListener("visibilitychange", handleFocusOrVisible);
      window.clearInterval(versionPoll);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [fetchSnapshot, checkBuildVersion]);

  const sendTerminalCommand = useCallback(
    async (userInput: string): Promise<QueenTerminalReply | null> => {
      try {
        const res = await fetch("/api/queen/terminal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_input: userInput }),
        });
        if (!res.ok) return null;
        const reply = (await res.json()) as QueenTerminalReply;
        await fetchSnapshot();
        return reply;
      } catch {
        return null;
      }
    },
    [fetchSnapshot]
  );

  const triggerPanic = useCallback(async (): Promise<QueenTerminalReply | null> => {
    try {
      const res = await fetch("/api/queen/panic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) return null;
      const reply = (await res.json()) as QueenTerminalReply;
      await fetchSnapshot();
      return reply;
    } catch {
      return null;
    }
  }, [fetchSnapshot]);

  const incubateScout = useCallback(
    async (payload: {
      name: string;
      role: string;
      channel: string;
      mission_focus: string;
    }): Promise<ScoutRecord | null> => {
      try {
        const res = await fetch("/api/scouts/incubate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return null;
        const created = (await res.json()) as ScoutRecord;
        await fetchSnapshot();
        return created;
      } catch {
        return null;
      }
    },
    [fetchSnapshot]
  );

  const transitionScoutState = useCallback(
    async (
      scoutId: string,
      newState: ScoutState,
      reason = "Operator state transition via Hive Orchestration"
    ): Promise<ScoutRecord | null> => {
      try {
        const res = await fetch(
          `/api/scouts/${encodeURIComponent(scoutId)}/transition`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ new_state: newState, reason }),
          }
        );
        if (!res.ok) return null;
        const updated = (await res.json()) as ScoutRecord;
        await fetchSnapshot();
        return updated;
      } catch {
        return null;
      }
    },
    [fetchSnapshot]
  );

  const toggleScoutChecklist = useCallback(
    async (scoutId: string, itemId: string): Promise<ScoutRecord | null> => {
      try {
        const res = await fetch(
          `/api/scouts/${encodeURIComponent(scoutId)}/checklist`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ item_id: itemId }),
          }
        );
        if (!res.ok) return null;
        const updated = (await res.json()) as ScoutRecord;
        await fetchSnapshot();
        return updated;
      } catch {
        return null;
      }
    },
    [fetchSnapshot]
  );

  const fetchScoutProfile = useCallback(
    async (scoutId: string): Promise<ScoutProfileResponse | null> => {
      try {
        const res = await fetch(
          `/api/scouts/${encodeURIComponent(scoutId)}/profile`
        );
        if (!res.ok) return null;
        return (await res.json()) as ScoutProfileResponse;
      } catch {
        return null;
      }
    },
    []
  );

  const createGarden = useCallback(
    async (payload: {
      garden_id?: string;
      garden_target_id?: string;
      name: string;
      access_channel: string;
      mission_description: string;
      bee_count: number;
      stages: Array<Record<string, unknown>>;
    }): Promise<GardenRecord | null> => {
      try {
        const res = await fetch("/api/gardens", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return null;
        const created = (await res.json()) as GardenRecord;
        await fetchSnapshot();
        return created;
      } catch {
        return null;
      }
    },
    [fetchSnapshot]
  );

  return {
    snapshot,
    connected,
    appVersion,
    gitSha,
    moduleVersions,
    fetchSnapshot,
    refreshSnapshot: fetchSnapshot,
    sendTerminalCommand,
    triggerPanic,
    incubateScout,
    transitionScoutState,
    toggleScoutChecklist,
    fetchScoutProfile,
    createGarden,
  };
}
