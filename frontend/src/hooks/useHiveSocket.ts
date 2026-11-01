import { useCallback, useEffect, useState } from "react";
import type {
  CircuitBreakerState,
  HiveEfficiencyTelemetry,
  HiveSnapshot,
  HiveWsEvent,
  QueenTerminalReply,
  ScoutRecord,
  ScoutState,
  WorkLogEntry,
} from "../types/hive";

const INITIAL_SNAPSHOT: HiveSnapshot = {
  target_active_scouts: 5,
  circuit_breaker_state: "CLOSED",
  scouts: [],
  missions: [],
  work_log: [],
};

const INITIAL_EFFICIENCY: HiveEfficiencyTelemetry = {
  active_scouts_count: 0,
  standby_scouts_count: 0,
  maturing_scouts_count: 0,
  quarantined_scouts_count: 0,
  max_concurrent_external_scouts: 5,
  mapped_routes_count: 0,
  saturated_routes_count: 0,
  total_turns_recorded: 0,
  route_uniqueness_ratio: 1.0,
  avg_scout_heat_score: 0.0,
  max_scout_heat_score: 0.0,
  preventive_cooldown_rotations: 0,
  sqlite_read_pool_size: 4,
  last_wal_checkpoint: null,
  genai_active_models: {
    queen_inspector: "gemini-3.1-pro-preview",
    scout_external: "gemini-3.8-flash",
    sandbox_digest: "gemini-3.5-flash-lite",
    sandbox_audio_ptt: "gemini-3.8-flash-tts",
    sandbox_sticker: "gemini-3.1-flash-lite-image",
    embedding: "gemini-embedding-001",
  },
  baileys_multidevice_active: true,
};

export function useHiveSocket() {
  const [snapshot, setSnapshot] = useState<HiveSnapshot>(INITIAL_SNAPSHOT);
  const [efficiency, setEfficiency] =
    useState<HiveEfficiencyTelemetry>(INITIAL_EFFICIENCY);
  const [connected, setConnected] = useState<boolean>(false);

  const fetchSnapshot = useCallback(async () => {
    try {
      const [resSnap, resEff] = await Promise.all([
        fetch("/api/hive/snapshot"),
        fetch("/api/hive/efficiency"),
      ]);
      if (resSnap.ok) {
        const data = (await resSnap.json()) as HiveSnapshot;
        setSnapshot(data);
      }
      if (resEff.ok) {
        const effData = (await resEff.json()) as HiveEfficiencyTelemetry;
        setEfficiency(effData);
      }
    } catch {
      // Offline / dev fallback
    }
  }, []);

  useEffect(() => {
    void fetchSnapshot();
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/ws/hive`;
    let socket: WebSocket | null = null;
    try {
      socket = new WebSocket(wsUrl);
      socket.onopen = () => setConnected(true);
      socket.onclose = () => setConnected(false);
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
    }

    return () => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [fetchSnapshot]);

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

  return {
    snapshot,
    efficiency,
    connected,
    refreshSnapshot: fetchSnapshot,
    sendTerminalCommand,
    triggerPanic,
    incubateScout,
    transitionScoutState,
    toggleScoutChecklist,
  };
}
