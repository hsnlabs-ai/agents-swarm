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
}> = [
  {
    id: "Scout-001",
    name: "Scout-001",
    defaultStageId: "front-1-surface",
    defaultStageLabel: "1. Surface Scope",
    defaultArm: "CONSULTATIVE_GIFT",
  },
  {
    id: "Scout-002",
    name: "Scout-002",
    defaultStageId: "front-2-routing",
    defaultStageLabel: "2. Intent Branches",
    defaultArm: "COMPARATIVE_TECH",
  },
  {
    id: "Scout-003",
    name: "Scout-003",
    defaultStageId: "front-3-fanout",
    defaultStageLabel: "3. Tool Calls",
    defaultArm: "COMPOUND_FANOUT",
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

  const activeScoutMeta = useMemo(() => {
    const norm = (selectedBeeId || "").trim().toLowerCase();
    const matched = CANONICAL_SCOUTS.find(
      (s) => s.id.toLowerCase() === norm || norm.endsWith(s.id.slice(-3).toLowerCase())
    );
    return matched || CANONICAL_SCOUTS[0];
  }, [selectedBeeId]);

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
    const tid = studioStatus?.thread_id || "";
    const threadParam = tid ? `&threadId=${encodeURIComponent(tid)}` : "";
    return `${backendOrigin}/studio/thread?baseUrl=${encodeURIComponent("http://127.0.0.1:2024")}${threadParam}`;
  }, [backendOrigin, studioStatus?.thread_id]);

  return (
    <div
      style={{
        borderRadius: 12,
        border: "1px solid #1e222d",
        background: "#111318",
        color: "#e4e4e7",
        overflow: "hidden",
        fontFamily:
          "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.24)",
      }}
    >
      {/* Compact Top Control Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10,
          padding: "8px 14px",
          background: "#161922",
          borderBottom: "1px solid #232734",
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
              background: "#0ea5e9",
              color: "#fff",
              fontWeight: 800,
              fontSize: 10.5,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          >
            LG
          </span>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#f4f4f5" }}>
            LangGraph Studio (:2024)
          </span>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              padding: "2px 8px",
              borderRadius: 999,
              background: studioStatus?.running
                ? "rgba(16, 185, 129, 0.14)"
                : "rgba(245, 158, 11, 0.16)",
              color: studioStatus?.running ? "#34d399" : "#fbbf24",
              border: studioStatus?.running
                ? "1px solid rgba(16, 185, 129, 0.32)"
                : "1px solid rgba(245, 158, 11, 0.35)",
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
                    background: isSelected
                      ? "rgba(16, 185, 129, 0.16)"
                      : "#1c202b",
                    color: isSelected ? "#6ee7b7" : "#a1a1aa",
                    border: isSelected
                      ? "1px solid rgba(16, 185, 129, 0.45)"
                      : "1px solid #2a2f3d",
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
              border: "1px solid #38bdf8",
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
              background: "#1c202b",
              color: "#d4d4d8",
              border: "1px solid #2e3446",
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
              background: "#1c202b",
              color: "#a1a1aa",
              border: "1px solid #2e3446",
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
          height: 680,
          background: "#111318",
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
            background: "#111318",
          }}
          allow="clipboard-read; clipboard-write"
        />
      </div>
    </div>
  );
};

export default ScoutLangGraphBlueprint;
