import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { PixelBeeActor, PixelGardenFlower } from "./PixelHiveCanvas";
import type { TurnRecord } from "../types/hive";

interface ScoutLangGraphBlueprintProps {
  gardenId: string;
  gardenName: string;
  accessChannel: string;
  flowers: PixelGardenFlower[];
  bees: PixelBeeActor[];
  colonyBees: PixelBeeActor[];
  recentTurns: TurnRecord[];
  selectedBeeId: string | null;
  onSelectBee: (beeId: string) => void;
  onSelectFlower: (flowerId: string) => void;
}

interface StudioStatusPayload {
  running: boolean;
  port: number;
  api_url: string;
  docs_url: string;
  studio_url: string;
  studio_thread_url: string;
  embedded_studio_url?: string;
  thread_id: string;
  assistant_id: string;
  graph_path?: string;
  info?: {
    version?: string;
    langgraph_py_version?: string;
  };
}

const CANONICAL_SCOUTS: Array<{
  id: string;
  name: string;
  defaultStageId: string;
  defaultStageLabel: string;
  defaultArm: string;
  defaultThreadId: string;
}> = [
  {
    id: "Scout-001",
    name: "Scout-001",
    defaultStageId: "front-1-surface",
    defaultStageLabel: "1. Surface Scope",
    defaultArm: "CONSULTATIVE_GIFT",
    defaultThreadId: "d0d737a0-db29-5dbb-ae88-e787fb89d3d0",
  },
  {
    id: "Scout-002",
    name: "Scout-002",
    defaultStageId: "front-2-routing",
    defaultStageLabel: "2. Intent Branches",
    defaultArm: "COMPARATIVE_TECH",
    defaultThreadId: "eb204981-7a48-5cfb-aa2d-93ca5f1f8309",
  },
  {
    id: "Scout-003",
    name: "Scout-003",
    defaultStageId: "front-3-fanout",
    defaultStageLabel: "3. Tool Calls",
    defaultArm: "COMPOUND_FANOUT",
    defaultThreadId: "bb89d74c-2f2d-5b28-82be-e5963bd7bee3",
  },
];

function resolveBackendOrigin(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:8090";
  const port = window.location.port;
  if (port === "5174") return "http://127.0.0.1:8091";
  if (port === "5173") return "http://127.0.0.1:8090";
  return window.location.origin;
}

export const ScoutLangGraphBlueprint: React.FC<ScoutLangGraphBlueprintProps> = ({
  gardenId,
  flowers,
  bees,
  colonyBees,
  recentTurns,
  selectedBeeId,
  onSelectBee,
  onSelectFlower,
}) => {
  const allBees = useMemo(() => {
    const map = new Map<string, PixelBeeActor>();
    for (const b of colonyBees) map.set(b.id, b);
    for (const b of bees) map.set(b.id, b);
    return Array.from(map.values());
  }, [bees, colonyBees]);

  const [localScoutId, setLocalScoutId] = useState<string>(
    selectedBeeId || CANONICAL_SCOUTS[0].id
  );

  useEffect(() => {
    if (selectedBeeId) {
      setLocalScoutId(selectedBeeId);
    }
  }, [selectedBeeId]);

  const activeScoutMeta = useMemo(() => {
    const norm = (localScoutId || selectedBeeId || "").trim().toLowerCase();
    const matched = CANONICAL_SCOUTS.find(
      (s) => s.id.toLowerCase() === norm || norm.endsWith(s.id.slice(-3).toLowerCase())
    );
    return matched || CANONICAL_SCOUTS[0];
  }, [localScoutId, selectedBeeId]);

  const activeBee = useMemo(() => {
    const targetLower = activeScoutMeta.id.toLowerCase();
    return (
      allBees.find(
        (b) =>
          b.id.toLowerCase() === targetLower ||
          (b.name || "").toLowerCase() === targetLower
      ) || null
    );
  }, [allBees, activeScoutMeta]);

  const boundFlower = useMemo(() => {
    const stageId = activeBee?.flowerId || activeScoutMeta.defaultStageId;
    return (
      flowers.find((f) => f.id === stageId) ||
      flowers.find(
        (f) =>
          (f.assignedScout || "").toLowerCase() === activeScoutMeta.id.toLowerCase()
      ) ||
      flowers[0] ||
      null
    );
  }, [flowers, activeBee, activeScoutMeta]);

  const latestTurn = useMemo(() => {
    const targetLower = activeScoutMeta.id.toLowerCase();
    return (
      recentTurns.find(
        (t) => (t.scout_id || "").toLowerCase() === targetLower
      ) ||
      recentTurns[0] ||
      null
    );
  }, [recentTurns, activeScoutMeta]);

  const [studioStatus, setStudioStatus] = useState<StudioStatusPayload | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);

  const backendOrigin = useMemo(() => resolveBackendOrigin(), []);
  const lastPrompt =
    latestTurn?.prompt_sent ||
    boundFlower?.promptSent ||
    "Oi! Comecei a falar com você por aqui agora. Em quais tipos de solicitação você consegue me ajudar?";
  const lastReply =
    latestTurn?.response_received ||
    boundFlower?.agentQuote ||
    "Olá! Posso ajudar você a consultar produtos, ofertas, carrinho e prazos de entrega.";

  const syncThreadAndEnsureDaemon = useCallback(
    async (forceRun = false) => {
      setIsSyncing(true);
      try {
        const stRes = await fetch(
          `/api/hive/scouts/studio-status?scout_id=${encodeURIComponent(activeScoutMeta.id)}`
        );
        let statusObj: StudioStatusPayload | null = null;
        if (stRes.ok) {
          statusObj = (await stRes.json()) as StudioStatusPayload;
        }
        if (!statusObj?.running) {
          const startRes = await fetch("/api/hive/scouts/studio-start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scout_id: activeScoutMeta.id }),
          });
          if (startRes.ok) {
            statusObj = (await startRes.json()) as StudioStatusPayload;
          }
        }
        const syncRes = await fetch("/api/hive/scouts/studio-sync-thread", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scout_id: activeScoutMeta.id,
            garden_target_id: gardenId || "sandbox",
            active_stage_id: boundFlower?.id || activeScoutMeta.defaultStageId,
            active_strategy_arm: activeScoutMeta.defaultArm,
            prompt_sent: lastPrompt,
            response_received: lastReply,
            force_run: forceRun,
          }),
        });
        if (syncRes.ok) {
          const syncData = await syncRes.json();
          setStudioStatus((prev) => ({
            ...(statusObj || prev || ({} as StudioStatusPayload)),
            running: Boolean(syncData.running),
            thread_id: syncData.thread_id,
            studio_url: syncData.studio_url,
            studio_thread_url: syncData.studio_thread_url,
            embedded_studio_url: syncData.embedded_studio_url,
          }));
          if (forceRun) {
            setIframeKey((k) => k + 1);
          }
        } else if (statusObj) {
          setStudioStatus(statusObj);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setIsSyncing(false);
      }
    },
    [activeScoutMeta, boundFlower, gardenId, lastPrompt, lastReply]
  );

  useEffect(() => {
    void syncThreadAndEnsureDaemon(false);
  }, [syncThreadAndEnsureDaemon]);

  const embeddedIframeSrc = useMemo(() => {
    const tid = activeScoutMeta.defaultThreadId || studioStatus?.thread_id || "";
    const threadParam = tid ? `&threadId=${encodeURIComponent(tid)}` : "";
    return `${backendOrigin}/studio/thread?baseUrl=${encodeURIComponent("http://127.0.0.1:2024")}${threadParam}`;
  }, [backendOrigin, activeScoutMeta.defaultThreadId, studioStatus?.thread_id]);

  return (
    <div
      style={{
        borderRadius: 12,
        border: "1px solid #e2e8f0",
        background: "#ffffff",
        color: "#0f172a",
        overflow: "hidden",
        fontFamily:
          "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
        boxShadow: "0 6px 20px rgba(15, 23, 42, 0.06)",
      }}
    >
      {/* Compact Top Control Bar (Light Theme) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10,
          padding: "8px 14px",
          background: "#f8fafc",
          borderBottom: "1px solid #e2e8f0",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 22,
              height: 22,
              borderRadius: 5,
              background: "#0284c7",
              color: "#fff",
              fontWeight: 800,
              fontSize: 10.5,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          >
            LG
          </span>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>
            LangGraph Studio (:2024)
          </span>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              padding: "2px 8px",
              borderRadius: 999,
              background: studioStatus?.running ? "#ecfdf5" : "#fffbeb",
              color: studioStatus?.running ? "#047857" : "#b45309",
              border: studioStatus?.running
                ? "1px solid #a7f3d0"
                : "1px solid #fde68a",
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          >
            {studioStatus?.running ? "● ONLINE" : "○ STARTING"}
          </span>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              marginLeft: 6,
            }}
          >
            {CANONICAL_SCOUTS.map((sc) => {
              const isSelected = sc.id === activeScoutMeta.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setLocalScoutId(sc.id);
                    onSelectBee(sc.id);
                    onSelectFlower(sc.defaultStageId);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "3px 9px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: isSelected ? 700 : 500,
                    cursor: "pointer",
                    background: isSelected ? "#eff6ff" : "#ffffff",
                    color: isSelected ? "#1d4ed8" : "#475569",
                    border: isSelected
                      ? "1px solid #93c5fd"
                      : "1px solid #cbd5e1",
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  }}
                >
                  {sc.id} · {sc.defaultStageLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void syncThreadAndEnsureDaemon(true)}
            style={{
              padding: "4px 10px",
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              cursor: isSyncing ? "wait" : "pointer",
              background: "#0284c7",
              color: "#ffffff",
              border: "1px solid #0369a1",
            }}
          >
            {isSyncing ? "Sincronizando..." : "▶ Executar Turno na Thread"}
          </button>
          <button
            type="button"
            onClick={() => setIframeKey((k) => k + 1)}
            style={{
              padding: "4px 9px",
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
              background: "#ffffff",
              color: "#334155",
              border: "1px solid #cbd5e1",
            }}
            title="Recarregar iframe do LangGraph Studio"
          >
            ↻ Recarregar
          </button>
          <a
            href={embeddedIframeSrc}
            target="_blank"
            rel="noreferrer"
            style={{
              padding: "4px 9px",
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              textDecoration: "none",
              background: "#ffffff",
              color: "#475569",
              border: "1px solid #cbd5e1",
            }}
          >
            ↗ Tela Cheia
          </a>
        </div>
      </div>

      {/* Embedded Official LangGraph Studio Iframe */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "clamp(680px, 76vh, 820px)",
          background: "#ffffff",
        }}
      >
        <iframe
          key={`${activeScoutMeta.id}-${studioStatus?.thread_id || "init"}-${iframeKey}`}
          src={embeddedIframeSrc}
          title={`LangGraph Studio - ${activeScoutMeta.id}`}
          style={{
            width: "100%",
            height: "100%",
            border: "none",
            display: "block",
            background: "#ffffff",
          }}
          allow="clipboard-read; clipboard-write"
        />
      </div>
    </div>
  );
};

export default ScoutLangGraphBlueprint;
