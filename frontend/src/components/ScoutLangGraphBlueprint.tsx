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
        } else if (statusObj) {
          setStudioStatus(statusObj);
        }
      } catch {
        // Ignore transient network errors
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
        border: "1px solid var(--line, #e2e8f0)",
        background: "#ffffff",
        overflow: "hidden",
        position: "relative",
        width: "100%",
        height: "clamp(680px, 76vh, 820px)",
      }}
    >
      <iframe
        key={`${activeScoutMeta.id}-${activeScoutMeta.defaultThreadId}`}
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
  );
};

export default ScoutLangGraphBlueprint;
