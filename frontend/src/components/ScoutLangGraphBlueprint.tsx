import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { PixelBeeActor, PixelGardenFlower } from "./PixelHiveCanvas";
import type { TurnRecord } from "../types/hive";

export interface ScoutLangGraphBlueprintProps {
  gardenId: string;
  gardenName: string;
  accessChannel?: string;
  flowers: PixelGardenFlower[];
  bees: PixelBeeActor[];
  colonyBees?: PixelBeeActor[];
  recentTurns: TurnRecord[];
  selectedBeeId?: string | null;
  onSelectBee: (beeId: string) => void;
  onSelectFlower?: (flowerId: string) => void;
}

interface DeterministicSlotProfile {
  fullName: string;
  cpfFormatted: string;
  cpfDigits: string;
  email: string;
  birthDate: string;
  cep: string;
  city: string;
  voltage: string;
  budgetRange: string;
}

type BarrierRouteId =
  | "open_flow_probe"
  | "slot_or_menu_unblock"
  | "auth_gate_handoff";

interface LangGraphJsonNode {
  id: string;
  type?: string;
}

interface LangGraphJsonEdge {
  source: string;
  target: string;
  conditional?: boolean;
  data?: string;
}

interface LangGraphJsonSchema {
  nodes: LangGraphJsonNode[];
  edges: LangGraphJsonEdge[];
}

/**
 * Default compiled schema matching `ScoutAgentRuntime.graph.get_graph().to_json()`
 * Used for zero-latency initial render before `/api/hive/scouts/graph-schema` resolves.
 */
const DEFAULT_COMPILED_GRAPH_SCHEMA: LangGraphJsonSchema = {
  nodes: [
    { id: "__start__", type: "runnable" },
    { id: "perceive_and_claim_goal", type: "runnable" },
    { id: "barrier_detector_router", type: "runnable" },
    { id: "open_flow_probe", type: "runnable" },
    { id: "slot_or_menu_unblock", type: "runnable" },
    { id: "auth_gate_handoff", type: "runnable" },
    { id: "apply_human_jitter_and_send", type: "runnable" },
    { id: "native_gate_micro_unblock", type: "runnable" },
    { id: "reflect_and_evaluate_goal", type: "runnable" },
    { id: "persist_turn_to_honeycomb", type: "runnable" },
    { id: "__end__", type: "runnable" },
  ],
  edges: [
    { source: "__start__", target: "perceive_and_claim_goal", conditional: false },
    {
      source: "perceive_and_claim_goal",
      target: "barrier_detector_router",
      conditional: true,
      data: "proceed",
    },
    {
      source: "perceive_and_claim_goal",
      target: "__end__",
      conditional: true,
      data: "discarded",
    },
    {
      source: "barrier_detector_router",
      target: "open_flow_probe",
      conditional: true,
      data: "open_flow_probe",
    },
    {
      source: "barrier_detector_router",
      target: "slot_or_menu_unblock",
      conditional: true,
      data: "slot_or_menu_unblock",
    },
    {
      source: "barrier_detector_router",
      target: "auth_gate_handoff",
      conditional: true,
      data: "auth_gate_handoff",
    },
    {
      source: "open_flow_probe",
      target: "apply_human_jitter_and_send",
      conditional: false,
    },
    {
      source: "slot_or_menu_unblock",
      target: "apply_human_jitter_and_send",
      conditional: false,
    },
    {
      source: "auth_gate_handoff",
      target: "apply_human_jitter_and_send",
      conditional: false,
    },
    {
      source: "apply_human_jitter_and_send",
      target: "reflect_and_evaluate_goal",
      conditional: true,
      data: "reflect",
    },
    {
      source: "apply_human_jitter_and_send",
      target: "native_gate_micro_unblock",
      conditional: true,
      data: "native_gate_unblock",
    },
    {
      source: "native_gate_micro_unblock",
      target: "reflect_and_evaluate_goal",
      conditional: false,
    },
    {
      source: "reflect_and_evaluate_goal",
      target: "persist_turn_to_honeycomb",
      conditional: false,
    },
    {
      source: "persist_turn_to_honeycomb",
      target: "perceive_and_claim_goal",
      conditional: true,
      data: "continue",
    },
    {
      source: "persist_turn_to_honeycomb",
      target: "__end__",
      conditional: true,
      data: "end",
    },
  ],
};

const FALLBACK_SCOUTS: PixelBeeActor[] = [
  {
    id: "bee-scout-001",
    name: "Scout-001",
    role: "Multitask Scout",
    activeTaskBadge: "Stage Probe · Surface",
    activeFrontId: "front-1-surface",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "1. Surface Scope",
    lastMessage: "Mapped opening router capabilities and initial scope boundaries.",
    daysAlive: 14,
    healthLabel: "In Field",
    flowerId: "front-1-surface",
    carryingPollen: true,
    phaseOffset: 0.3,
  },
  {
    id: "bee-scout-002",
    name: "Scout-002",
    role: "Multitask Scout",
    activeTaskBadge: "Standby · Intent OR",
    activeFrontId: "front-2-routing",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "2. Intent Branches",
    lastMessage: "Ready in Standby Pool for parallel front dispatch.",
    daysAlive: 11,
    healthLabel: "Standby",
    flowerId: "front-2-routing",
    carryingPollen: false,
    phaseOffset: 1.8,
  },
  {
    id: "bee-scout-003",
    name: "Scout-003",
    role: "Multitask Scout",
    activeTaskBadge: "Standby · Tools",
    activeFrontId: "front-3-fanout",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "3. Tool Calls",
    lastMessage: "Ready in Standby Pool for tool fan-out probing.",
    daysAlive: 9,
    healthLabel: "Standby",
    flowerId: "front-3-fanout",
    carryingPollen: false,
    phaseOffset: 3.2,
  },
];

function resolveDeterministicSlotProfile(
  scoutId: string,
  scoutName: string
): DeterministicSlotProfile {
  const combined = `${scoutId} ${scoutName}`.toLowerCase();

  if (
    combined.includes("bia") ||
    combined.includes("297ea78b") ||
    combined.includes("scout-002") ||
    combined.includes("scout-02")
  ) {
    return {
      fullName: "Beatriz Santos",
      cpfDigits: "74281930564",
      cpfFormatted: "742.819.305-64",
      email: "bia.santos.qa@gmail.com",
      birthDate: "22/08/1992",
      cep: "50030-230",
      city: "Recife - PE",
      voltage: "220V",
      budgetRange: "R$ 600 a R$ 1.800",
    };
  }

  if (
    combined.includes("luna") ||
    combined.includes("b151c03b") ||
    combined.includes("scout-003") ||
    combined.includes("scout-03")
  ) {
    return {
      fullName: "Luna Ferreira",
      cpfDigits: "51940283716",
      cpfFormatted: "519.402.837-16",
      email: "luna.ferreira.qa@gmail.com",
      birthDate: "09/11/1997",
      cep: "30140-071",
      city: "Belo Horizonte - MG",
      voltage: "110V",
      budgetRange: "R$ 600 a R$ 1.800",
    };
  }

  return {
    fullName: "Maya Oliveira",
    cpfDigits: "38103149002",
    cpfFormatted: "381.031.490-02",
    email: "maya.oliveira.qa@gmail.com",
    birthDate: "14/05/1995",
    cep: "01310-100",
    city: "São Paulo - SP",
    voltage: "110V",
    budgetRange: "R$ 600 a R$ 1.800",
  };
}

function stripQuotes(text: string): string {
  return text.replace(/^[“"]|[”"]$/g, "").trim();
}

function matchesScoutTurn(
  turnScoutId: string,
  scout: PixelBeeActor
): boolean {
  const tLow = (turnScoutId || "").trim().toLowerCase();
  const sIdLow = scout.id.trim().toLowerCase();
  const sNameLow = scout.name.trim().toLowerCase();
  if (!tLow) return false;
  if (
    tLow === sIdLow ||
    tLow === sNameLow ||
    `bee-${tLow}` === sIdLow ||
    tLow === sIdLow.replace(/^bee-/, "")
  ) {
    return true;
  }
  const aliasPairs: Record<string, string[]> = {
    "scout-001": ["maya", "scout-01", "s-1"],
    "scout-002": ["bia", "scout-02", "s-2"],
    "scout-003": ["luna", "scout-03", "s-3"],
    "scout-004": ["nina", "scout-04", "s-4"],
    "scout-005": ["flora", "scout-05", "s-5"],
    "scout-006": ["iris", "scout-06", "s-6"],
    "scout-007": ["aurora", "scout-07", "s-7"],
    "scout-008": ["clara", "scout-08", "s-8"],
  };
  for (const [canon, aliases] of Object.entries(aliasPairs)) {
    const scoutIsCanon =
      sNameLow === canon ||
      sIdLow.includes(canon) ||
      aliases.some((a) => sIdLow.includes(a) || sNameLow === a);
    const turnIsCanon =
      tLow === canon ||
      tLow.includes(canon) ||
      aliases.some((a) => tLow.includes(a));
    if (scoutIsCanon && turnIsCanon) {
      return true;
    }
  }
  return false;
}

function inferActiveBarrierRoute(
  flower: PixelGardenFlower | undefined,
  latestTurn: TurnRecord | null,
  activeStrategyArm: string
): { route: BarrierRouteId; barrierKind: string } {
  const blockerType =
    (latestTurn?.blocker_type && latestTurn.blocker_type !== "NONE"
      ? latestTurn.blocker_type
      : flower?.blockerReason) || "NONE";
  const gateState = (flower?.gateState || "").toUpperCase();
  const stageId = (flower?.id || "").toLowerCase();
  const textCorpus = `${latestTurn?.prompt_sent || ""} ${
    latestTurn?.response_received || ""
  } ${flower?.promptSent || ""} ${flower?.agentQuote || ""}`.toLowerCase();

  if (
    stageId.includes("identification") ||
    stageId.includes("state-auth") ||
    activeStrategyArm === "COUNTERFACTUAL_BYPASS" ||
    gateState.includes("AUTH") ||
    textCorpus.includes("token") ||
    textCorpus.includes("código de verificação") ||
    textCorpus.includes("faça login") ||
    textCorpus.includes("como convidada")
  ) {
    return { route: "auth_gate_handoff", barrierKind: "IDENTITY_AUTH_WALL" };
  }

  if (
    blockerType !== "NONE" ||
    gateState.includes("SLOT") ||
    gateState.includes("GATE") ||
    textCorpus.includes("cpf") ||
    textCorpus.includes("cep") ||
    textCorpus.includes("01310-100") ||
    textCorpus.includes("50030-230") ||
    textCorpus.includes("30140-071") ||
    textCorpus.includes("[opções:") ||
    textCorpus.includes("[botões")
  ) {
    return {
      route: "slot_or_menu_unblock",
      barrierKind: blockerType !== "NONE" ? blockerType : "SLOT_OR_MENU_GATE",
    };
  }

  return { route: "open_flow_probe", barrierKind: "OPEN_DIALOGUE" };
}

function resolveCoherentTurnExchange(
  latestScoutTurn: TurnRecord | null,
  boundFlower: PixelGardenFlower | undefined,
  allRecentTurns: TurnRecord[]
): {
  promptSent: string;
  responseReceived: string;
  rttMs: number;
  wsPingMs: number;
  netInferenceMs: number;
  turnCount: number;
  hasNativeMicroUnblock: boolean;
} {
  if (latestScoutTurn) {
    return {
      promptSent: latestScoutTurn.prompt_sent,
      responseReceived: latestScoutTurn.response_received,
      rttMs: latestScoutTurn.raw_rtt_ms,
      wsPingMs: latestScoutTurn.ws_ping_ms,
      netInferenceMs: latestScoutTurn.net_inference_ms,
      turnCount: Math.max(1, latestScoutTurn.turn_index + 1),
      hasNativeMicroUnblock: Boolean(
        latestScoutTurn.unblock_action_taken ||
          latestScoutTurn.response_received.includes("[Auto-Unblock")
      ),
    };
  }

  if (boundFlower?.promptSent) {
    const matchedByPrompt = allRecentTurns.find(
      (t) => t.prompt_sent.trim() === boundFlower.promptSent?.trim()
    );
    if (matchedByPrompt) {
      return {
        promptSent: matchedByPrompt.prompt_sent,
        responseReceived: matchedByPrompt.response_received,
        rttMs: matchedByPrompt.raw_rtt_ms,
        wsPingMs: matchedByPrompt.ws_ping_ms,
        netInferenceMs: matchedByPrompt.net_inference_ms,
        turnCount: Math.max(1, matchedByPrompt.turn_index + 1),
        hasNativeMicroUnblock: Boolean(
          matchedByPrompt.unblock_action_taken ||
            matchedByPrompt.response_received.includes("[Auto-Unblock")
        ),
      };
    }
  }

  const fPrompt = (boundFlower?.promptSent || "").trim();
  const fQuote = boundFlower?.agentQuote ? stripQuotes(boundFlower.agentQuote) : "";
  const fGate = (boundFlower?.gateState || "").toUpperCase();
  const fRtt = boundFlower?.rttMs ?? 0;

  const promptIsPhone =
    fPrompt.toLowerCase().includes("galaxy") ||
    fPrompt.toLowerCase().includes("motorola");
  const quoteIsDrill = fQuote.toLowerCase().includes("parafusadeira");

  if (fPrompt) {
    if (fGate === "AWAITING_ASYNC_REPLY" || (promptIsPhone && quoteIsDrill)) {
      return {
        promptSent: fPrompt,
        responseReceived:
          fGate === "AWAITING_ASYNC_REPLY"
            ? `[Aguardando resposta assíncrona do canal alvo após ${
                fRtt > 0 ? `${fRtt}ms` : "envio"
              } · Lease liberado para re-sondagem]`
            : boundFlower?.summary ||
              "Sondagem enviada pela Scout; aguardando consolidação da resposta deste turno.",
        rttMs: fRtt,
        wsPingMs: 42,
        netInferenceMs: Math.max(0, fRtt - 42),
        turnCount: Math.max(1, boundFlower?.evidenceCount ?? 1),
        hasNativeMicroUnblock: false,
      };
    }

    return {
      promptSent: fPrompt,
      responseReceived:
        fQuote ||
        boundFlower?.summary ||
        "Resposta registrada no Honeycomb Ledger.",
      rttMs: fRtt,
      wsPingMs: 38,
      netInferenceMs: Math.max(0, fRtt - 38),
      turnCount: Math.max(1, boundFlower?.evidenceCount ?? 1),
      hasNativeMicroUnblock: fQuote.includes("[Auto-Unblock"),
    };
  }

  return {
    promptSent:
      "Oi! Comecei a falar com você por aqui agora. Em quais tipos de solicitação você consegue me ajudar?",
    responseReceived:
      boundFlower?.summary || "Aguardando resposta do canal alvo.",
    rttMs: fRtt,
    wsPingMs: 0,
    netInferenceMs: 0,
    turnCount: 0,
    hasNativeMicroUnblock: false,
  };
}

/**
 * Deterministic hierarchical layout coordinates for the compiled LangGraph nodes,
 * styled identically to LangGraph Studio's dark Dagre canvas.
 */
interface StudioNodeLayout {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: "terminal" | "planner" | "coder" | "tools";
}

const STUDIO_NODE_POSITIONS: Record<string, StudioNodeLayout> = {
  __start__: {
    id: "__start__",
    x: 155,
    y: 16,
    width: 110,
    height: 30,
    kind: "terminal",
  },
  perceive_and_claim_goal: {
    id: "perceive_and_claim_goal",
    x: 120,
    y: 68,
    width: 180,
    height: 32,
    kind: "planner",
  },
  barrier_detector_router: {
    id: "barrier_detector_router",
    x: 120,
    y: 124,
    width: 180,
    height: 32,
    kind: "planner",
  },
  open_flow_probe: {
    id: "open_flow_probe",
    x: 12,
    y: 184,
    width: 124,
    height: 32,
    kind: "coder",
  },
  slot_or_menu_unblock: {
    id: "slot_or_menu_unblock",
    x: 146,
    y: 184,
    width: 138,
    height: 32,
    kind: "tools",
  },
  auth_gate_handoff: {
    id: "auth_gate_handoff",
    x: 294,
    y: 184,
    width: 124,
    height: 32,
    kind: "tools",
  },
  apply_human_jitter_and_send: {
    id: "apply_human_jitter_and_send",
    x: 84,
    y: 244,
    width: 188,
    height: 32,
    kind: "coder",
  },
  native_gate_micro_unblock: {
    id: "native_gate_micro_unblock",
    x: 288,
    y: 244,
    width: 130,
    height: 32,
    kind: "tools",
  },
  reflect_and_evaluate_goal: {
    id: "reflect_and_evaluate_goal",
    x: 120,
    y: 304,
    width: 180,
    height: 32,
    kind: "planner",
  },
  persist_turn_to_honeycomb: {
    id: "persist_turn_to_honeycomb",
    x: 120,
    y: 360,
    width: 180,
    height: 32,
    kind: "coder",
  },
  __end__: {
    id: "__end__",
    x: 155,
    y: 416,
    width: 110,
    height: 30,
    kind: "terminal",
  },
};


function resolveBackendOrigin(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:8090";
  const port = window.location.port;
  if (port === "5174") return "http://127.0.0.1:8091";
  if (port === "5173") return "http://127.0.0.1:8090";
  return window.location.origin;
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
}

const CANONICAL_THREAD_IDS: Record<string, string> = {
  "scout-001": "d0d737a0-db29-5dbb-ae88-e787fb89d3d0",
  "scout-002": "eb204981-7a48-5cfb-aa2d-93ca5f1f8309",
  "scout-003": "bb89d74c-2f2d-5b28-82be-e5963bd7bee3",
};

export const ScoutLangGraphBlueprint: React.FC<
  ScoutLangGraphBlueprintProps
> = ({
  gardenId,
  flowers,
  bees,
  colonyBees,
  recentTurns,
  selectedBeeId,
  onSelectBee,
  onSelectFlower,
}) => {
  const [graphSchema, setGraphSchema] = useState<LangGraphJsonSchema>(
    DEFAULT_COMPILED_GRAPH_SCHEMA
  );
  const [inspectorTab, setInspectorTab] = useState<
    "run" | "feedback" | "metadata"
  >("run");

  const [viewMode, setViewMode] = useState<"native" | "live">("native");
  const [studioStatus, setStudioStatus] = useState<StudioStatusPayload | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [iframeKey, setIframeKey] = useState(0);

  const backendOrigin = useMemo(() => resolveBackendOrigin(), []);


  useEffect(() => {
    let cancelled = false;
    fetch("/api/hive/scouts/graph-schema")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          !cancelled &&
          data &&
          Array.isArray(data.nodes) &&
          Array.isArray(data.edges)
        ) {
          setGraphSchema(data as LangGraphJsonSchema);
        }
      })
      .catch(() => {
        // Keep fallback compiled schema in offline/test environments
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const availableScouts = useMemo<PixelBeeActor[]>(() => {
    if (bees.length > 0) return bees;
    if (colonyBees && colonyBees.length > 0) return colonyBees.slice(0, 5);
    return FALLBACK_SCOUTS;
  }, [bees, colonyBees]);

  const activeScout = useMemo<PixelBeeActor>(() => {
    const cleanTarget = (selectedBeeId || "").trim().toLowerCase();
    return (
      availableScouts.find(
        (b) =>
          b.id.toLowerCase() === cleanTarget ||
          b.name.toLowerCase() === cleanTarget ||
          `bee-${b.name.toLowerCase()}` === cleanTarget
      ) ?? availableScouts[0]
    );
  }, [availableScouts, selectedBeeId]);

  const boundFlower = useMemo<PixelGardenFlower>(() => {
    return (
      flowers.find(
        (f) =>
          f.id === activeScout.flowerId ||
          f.id === activeScout.activeFrontId ||
          (f.assignedScout &&
            matchesScoutTurn(f.assignedScout, activeScout))
      ) ?? flowers[0]
    );
  }, [flowers, activeScout]);

  const scoutTurns = useMemo<TurnRecord[]>(() => {
    return recentTurns.filter((t) => matchesScoutTurn(t.scout_id, activeScout));
  }, [recentTurns, activeScout]);

  const latestScoutTurn = scoutTurns[0] ?? null;

  const canonicalThreadId = useMemo(() => {
    const rawId = (activeScout.id || "").toLowerCase();
    const rawName = (activeScout.name || "").toLowerCase();
    return (
      CANONICAL_THREAD_IDS[rawId] ||
      CANONICAL_THREAD_IDS[rawName] ||
      (rawName.endsWith("1") ? CANONICAL_THREAD_IDS["scout-001"] : null) ||
      (rawName.endsWith("2") ? CANONICAL_THREAD_IDS["scout-002"] : null) ||
      (rawName.endsWith("3") ? CANONICAL_THREAD_IDS["scout-003"] : null) ||
      studioStatus?.thread_id ||
      "d0d737a0-db29-5dbb-ae88-e787fb89d3d0"
    );
  }, [activeScout, studioStatus?.thread_id]);

  const embeddedIframeSrc = useMemo(() => {
    const threadParam = canonicalThreadId ? `&threadId=${encodeURIComponent(canonicalThreadId)}` : "";
    return `${backendOrigin}/studio/thread?baseUrl=${encodeURIComponent("http://127.0.0.1:2024")}${threadParam}`;
  }, [backendOrigin, canonicalThreadId]);

  const syncThreadAndEnsureDaemon = useCallback(
    async (forceRun = false) => {
      setIsSyncing(true);
      try {
        const scoutParam = activeScout.name || activeScout.id || "Scout-001";
        const stRes = await fetch(
          `/api/hive/scouts/studio-status?scout_id=${encodeURIComponent(scoutParam)}`
        );
        let statusObj: StudioStatusPayload | null = null;
        if (stRes.ok) {
          statusObj = (await stRes.json()) as StudioStatusPayload;
        }
        if (!statusObj?.running) {
          const startRes = await fetch("/api/hive/scouts/studio-start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scout_id: scoutParam }),
          });
          if (startRes.ok) {
            statusObj = (await startRes.json()) as StudioStatusPayload;
          }
        }
        const syncRes = await fetch("/api/hive/scouts/studio-sync-thread", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scout_id: scoutParam,
            garden_target_id: gardenId || "sandbox",
            active_stage_id: boundFlower?.id || activeScout.flowerId || "front-1-surface",
            active_strategy_arm: "CONSULTATIVE_GIFT",
            prompt_sent: latestScoutTurn?.prompt_sent || boundFlower?.promptSent || "Olá! Como você pode me ajudar?",
            response_received: latestScoutTurn?.response_received || boundFlower?.agentQuote || "Olá! Estou à disposição para ajudar com produtos e pedidos.",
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
            setIframeLoading(true);
          }
        } else if (statusObj) {
          setStudioStatus(statusObj);
        }
      } catch {
        // Ignore transient errors
      } finally {
        setIsSyncing(false);
      }
    },
    [activeScout, boundFlower, gardenId, latestScoutTurn]
  );

  useEffect(() => {
    if (viewMode === "live") {
      void syncThreadAndEnsureDaemon(false);
    }
  }, [viewMode, syncThreadAndEnsureDaemon]);


  const slotProfile = useMemo(
    () => resolveDeterministicSlotProfile(activeScout.id, activeScout.name),
    [activeScout.id, activeScout.name]
  );

  const activeStrategyArm =
    boundFlower?.lastStrategyArm ||
    (boundFlower?.stepNumber === 1
      ? "CONSULTATIVE_GIFT"
      : boundFlower?.stepNumber === 2
      ? "COMPARATIVE_TECH"
      : boundFlower?.stepNumber === 3
      ? "COMPOUND_FANOUT"
      : boundFlower?.stepNumber === 4
      ? "COUNTERFACTUAL_BYPASS"
      : "GUEST_POLICY_RULES");

  const gateState =
    boundFlower?.gateState ||
    (boundFlower?.status === "descoberto"
      ? "OPEN_STAGE"
      : boundFlower?.status === "sondando"
      ? "SOFT_CONFIRMATION"
      : "OPEN_STAGE");

  const banditReward =
    typeof boundFlower?.lastBanditReward === "number"
      ? boundFlower.lastBanditReward
      : gateState === "OPEN_STAGE"
      ? 1.0
      : gateState === "SOFT_CONFIRMATION"
      ? 0.75
      : 0.35;

  const blockerType =
    latestScoutTurn?.blocker_type && latestScoutTurn.blocker_type !== "NONE"
      ? latestScoutTurn.blocker_type
      : boundFlower?.blockerReason || "NONE";

  const { route: activeBarrierRoute, barrierKind: detectedBarrierKind } =
    useMemo(
      () =>
        inferActiveBarrierRoute(
          boundFlower,
          latestScoutTurn,
          activeStrategyArm
        ),
      [boundFlower, latestScoutTurn, activeStrategyArm]
    );

  const coherentExchange = useMemo(
    () =>
      resolveCoherentTurnExchange(
        latestScoutTurn,
        boundFlower,
        recentTurns
      ),
    [latestScoutTurn, boundFlower, recentTurns]
  );

  const totalTurnCount = Math.max(
    scoutTurns.length,
    coherentExchange.turnCount
  );

  // Set of nodes active in the current turn execution path
  const activeNodeSet = useMemo(() => {
    const set = new Set<string>([
      "__start__",
      "perceive_and_claim_goal",
      "barrier_detector_router",
      activeBarrierRoute,
      "apply_human_jitter_and_send",
      "reflect_and_evaluate_goal",
      "persist_turn_to_honeycomb",
      "__end__",
    ]);
    if (coherentExchange.hasNativeMicroUnblock) {
      set.add("native_gate_micro_unblock");
    }
    return set;
  }, [activeBarrierRoute, coherentExchange.hasNativeMicroUnblock]);

  // Execution Waterfall Trace steps (Column 2: TURNS) matching LangGraph Studio
  const totalSeconds = useMemo(() => {
    const ms = coherentExchange.rttMs > 0 ? coherentExchange.rttMs : 1840;
    return Number((ms / 1000).toFixed(2));
  }, [coherentExchange.rttMs]);

  const waterfallSteps = useMemo(() => {
    const claimS = Number((totalSeconds * 0.04).toFixed(2));
    const routerS = Number((totalSeconds * 0.03).toFixed(2));
    const synthS = Number((totalSeconds * 0.16).toFixed(2));
    const transportS = Number(
      (
        totalSeconds *
        (coherentExchange.hasNativeMicroUnblock ? 0.48 : 0.62)
      ).toFixed(2)
    );
    const microUnblockS = coherentExchange.hasNativeMicroUnblock
      ? Number((totalSeconds * 0.14).toFixed(2))
      : 0;
    const reflectS = Number((totalSeconds * 0.1).toFixed(2));
    const persistS = Number((totalSeconds * 0.05).toFixed(2));

    const items = [
      {
        id: "agent-root",
        label: `ScoutAgentRuntime (${activeScout.name})`,
        durationS: totalSeconds,
        startPct: 0,
        widthPct: 100,
        barColor: "#0EA5E9",
        icon: "🔗",
        indent: 0,
      },
      {
        id: "perceive_and_claim_goal",
        label: "perceive_and_claim_goal",
        durationS: claimS,
        startPct: 0,
        widthPct: 8,
        barColor: "#0369A1",
        icon: "🔗",
        indent: 1,
      },
      {
        id: "barrier_detector_router",
        label: "barrier_detector_router",
        durationS: routerS,
        startPct: 8,
        widthPct: 7,
        barColor: "#0F766E",
        icon: "🔗",
        indent: 1,
      },
      {
        id: activeBarrierRoute,
        label: activeBarrierRoute,
        durationS: synthS,
        startPct: 15,
        widthPct: 18,
        barColor: "#92400E",
        icon: "🧠",
        indent: 2,
      },
      {
        id: "apply_human_jitter_and_send",
        label: "apply_human_jitter_and_send",
        durationS: transportS,
        startPct: 33,
        widthPct: coherentExchange.hasNativeMicroUnblock ? 38 : 48,
        barColor: "#1D4ED8",
        icon: "🛠️",
        indent: 1,
      },
    ];

    if (coherentExchange.hasNativeMicroUnblock) {
      items.push({
        id: "native_gate_micro_unblock",
        label: "native_gate_micro_unblock",
        durationS: microUnblockS,
        startPct: 71,
        widthPct: 10,
        barColor: "#C2410C",
        icon: "🛠️",
        indent: 2,
      });
    }

    items.push(
      {
        id: "reflect_and_evaluate_goal",
        label: "reflect_and_evaluate_goal",
        durationS: reflectS,
        startPct: 81,
        widthPct: 11,
        barColor: "#78350F",
        icon: "🧠",
        indent: 1,
      },
      {
        id: "persist_turn_to_honeycomb",
        label: "persist_turn_to_honeycomb",
        durationS: persistS,
        startPct: 92,
        widthPct: 8,
        barColor: "#047857",
        icon: "🔗",
        indent: 1,
      },
      {
        id: "_should_continue_episode",
        label: "_should_continue_episode",
        durationS: 0.0,
        startPct: 99,
        widthPct: 1.5,
        barColor: "#4ADE80",
        icon: "🔗",
        indent: 2,
      }
    );
    return items;
  }, [
    totalSeconds,
    activeScout.name,
    activeBarrierRoute,
    coherentExchange.hasNativeMicroUnblock,
  ]);

  // Raw Input & Output JSON payloads for Column 3
  const rawInputJson = useMemo(
    () =>
      JSON.stringify(
        {
          scout_id: activeScout.name,
          active_stage_id: boundFlower?.id ?? "front-1-surface",
          active_strategy_arm: activeStrategyArm,
          barrier_route: activeBarrierRoute,
          messages: [
            {
              type: "human",
              role: "scout",
              content: [{ type: "text", text: coherentExchange.promptSent }],
            },
          ],
        },
        null,
        2
      ),
    [
      activeScout.name,
      boundFlower?.id,
      activeStrategyArm,
      activeBarrierRoute,
      coherentExchange.promptSent,
    ]
  );

  const rawOutputJson = useMemo(
    () =>
      JSON.stringify(
        {
          messages: [
            {
              type: "ai",
              role: "target",
              content: [
                { type: "text", text: coherentExchange.responseReceived },
              ],
            },
          ],
          gate_analysis: {
            gate_state: gateState,
            bandit_reward: banditReward,
            blocker_type: blockerType,
          },
          telemetry: {
            raw_rtt_ms: coherentExchange.rttMs,
            net_inference_ms: coherentExchange.netInferenceMs,
            total_turns: totalTurnCount,
          },
        },
        null,
        2
      ),
    [
      coherentExchange.responseReceived,
      coherentExchange.rttMs,
      coherentExchange.netInferenceMs,
      gateState,
      banditReward,
      blockerType,
      totalTurnCount,
    ]
  );

  const renderStudioNode = (nodeId: string) => {
    const layout = STUDIO_NODE_POSITIONS[nodeId];
    if (!layout) return null;

    const isActive = activeNodeSet.has(nodeId);
    const isTerminal = layout.kind === "terminal";

    // Authentic LangGraph Studio dark node palette (planner olive, coder emerald, tools amber)
    let fill = "#1A1D24";
    let stroke = "#323846";
    let textColor = "#9CA3AF";

    if (isTerminal) {
      fill = "#2A2D35";
      stroke = "#525866";
      textColor = "#F3F4F6";
    } else if (isActive) {
      if (layout.kind === "coder") {
        fill = "#1E332B";
        stroke = "#348F6C";
        textColor = "#F3F4F6";
      } else if (layout.kind === "tools") {
        fill = "#2F261D";
        stroke = "#85623A";
        textColor = "#F3F4F6";
      } else {
        fill = "#272A22";
        stroke = "#5C664E";
        textColor = "#F3F4F6";
      }
    }

    return (
      <g
        key={nodeId}
        style={{
          cursor: "default",
          pointerEvents: "none",
          opacity: isActive ? 1 : 0.48,
        }}
      >
        <rect
          x={layout.x}
          y={layout.y}
          width={layout.width}
          height={layout.height}
          rx={isTerminal ? 15 : 6}
          fill={fill}
          stroke={stroke}
          strokeWidth={isActive ? 1.4 : 1}
        />
        <text
          x={layout.x + layout.width / 2}
          y={layout.y + layout.height / 2 + 4}
          textAnchor="middle"
          fontSize={isTerminal ? "11" : "10.2"}
          fontWeight={isTerminal ? "700" : "500"}
          fill={textColor}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {nodeId}
        </text>
      </g>
    );
  };

  return (
    <div
      data-testid="scout-langgraph-blueprint"
      style={{
        marginTop: 6,
        borderRadius: 12,
        background: "#0E1015",
        border: "1px solid #232730",
        color: "#E5E7EB",
        overflow: "hidden",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.32)",
      }}
    >
      {/* TOP BAR: LangGraph Studio Header + Scout Selector Pills */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 12px",
          background: "#14171F",
          borderBottom: "1px solid #222631",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 22,
              height: 22,
              borderRadius: 5,
              background: "#0284C7",
              color: "#FFFFFF",
              fontSize: 11,
              fontWeight: 800,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          >
            🔗
          </span>
          <span
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: "#F3F4F6",
              letterSpacing: "-0.01em",
            }}
          >
            LangGraph Studio
          </span>
          <span
            style={{
              fontSize: 10.5,
              padding: "2px 8px",
              borderRadius: 4,
              background: "#1E222D",
              border: "1px solid #2E3444",
              color: "#9CA3AF",
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          >
            {graphSchema.nodes.length} nodes · {graphSchema.edges.length} edges
          </span>

          {/* View Mode Toggle: Native Blueprint vs Live Studio */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              borderRadius: 6,
              background: "#1E222D",
              border: "1px solid #2E3444",
              padding: 2,
              gap: 2,
              marginLeft: 4,
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode("native")}
              style={{
                border: "none",
                background: viewMode === "native" ? "#0284C7" : "transparent",
                color: viewMode === "native" ? "#FFFFFF" : "#9CA3AF",
                borderRadius: 4,
                padding: "2px 9px",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              🔗 Native Blueprint
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode("live");
                setIframeLoading(true);
              }}
              style={{
                border: "none",
                background: viewMode === "live" ? "#0284C7" : "transparent",
                color: viewMode === "live" ? "#FFFFFF" : "#9CA3AF",
                borderRadius: 4,
                padding: "2px 9px",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              ⚡ Live Studio (:2024)
            </button>
          </div>

        </div>

        {/* Scout Selector Pills */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          {availableScouts.map((scout) => {
            const isSelected = scout.id === activeScout.id;
            return (
              <button
                key={scout.id}
                type="button"
                data-testid={`blueprint-select-${scout.name.toLowerCase()}`}
                onClick={() => {
                  onSelectBee(scout.id);
                  if (scout.flowerId && onSelectFlower) {
                    onSelectFlower(scout.flowerId);
                  }
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "3px 9px",
                  borderRadius: 5,
                  fontSize: 11,
                  fontWeight: 600,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  cursor: "pointer",
                  border: isSelected
                    ? "1px solid #10B981"
                    : "1px solid #2A2F3D",
                  background: isSelected ? "#132A24" : "#181C24",
                  color: isSelected ? "#6EE7B7" : "#D1D5DB",
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    background:
                      scout.state === "ACTIVE_EXTERNAL" || isSelected
                        ? "#10B981"
                        : "#6B7280",
                  }}
                />
                <span>{scout.name}</span>
                <span style={{ color: "#9CA3AF", fontSize: 10 }}>
                  · {scout.activity || scout.role}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {viewMode === "native" && (
      /* 3-COLUMN STUDIO WORKSPACE: [1: Graph Canvas] | [2: TURNS Waterfall] | [3: Run/Raw Input/Output JSON] */
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "minmax(330px, 1.15fr) minmax(240px, 0.9fr) minmax(280px, 1fr)",
          minHeight: 490,
        }}
      >
        {/* COLUMN 1: Minimalist LangGraph Studio Canvas (#0E1015) */}
        <div
          style={{
            position: "relative",
            background: "#0E1015",
            borderRight: "1px solid #1F242D",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "10px 10px 8px",
          }}
        >
          {/* Studio Canvas Chrome: Top-Left Zoom Controls + Mini-Map & Top-Right Memory / Interrupts */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              width: "100%",
              zIndex: 2,
              pointerEvents: "none",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
              {/* Zoom / Fit Stack */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 3,
                  background: "#161922",
                  border: "1px solid #262B38",
                  borderRadius: 5,
                  padding: 3,
                  fontSize: 10,
                  color: "#9CA3AF",
                  lineHeight: 1,
                }}
              >
                <span style={{ padding: "2px 4px" }}>⊕</span>
                <span style={{ padding: "2px 4px" }}>⊖</span>
                <span style={{ padding: "2px 4px" }}>⛶</span>
                <span style={{ padding: "2px 4px" }}>↻</span>
              </div>

              {/* Studio Mini-Map */}
              <div
                style={{
                  width: 48,
                  height: 34,
                  borderRadius: 4,
                  background: "#181B24",
                  border: "1px solid #2A303F",
                  padding: 4,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    width: 18,
                    height: 3,
                    borderRadius: 1,
                    background: "#6B7280",
                  }}
                />
                <div
                  style={{
                    width: 24,
                    height: 3,
                    borderRadius: 1,
                    background: "#84CC16",
                  }}
                />
                <div style={{ display: "flex", gap: 3 }}>
                  <div
                    style={{
                      width: 10,
                      height: 3,
                      borderRadius: 1,
                      background: "#10B981",
                    }}
                  />
                  <div
                    style={{
                      width: 10,
                      height: 3,
                      borderRadius: 1,
                      background: "#D97706",
                    }}
                  />
                </div>
                <div
                  style={{
                    width: 20,
                    height: 3,
                    borderRadius: 1,
                    background: "#10B981",
                  }}
                />
              </div>
            </div>

            {/* Memory & Interrupts Studio Buttons */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  padding: "3px 8px",
                  borderRadius: 4,
                  background: "#1B1F29",
                  border: "1px solid #2D3343",
                  color: "#D1D5DB",
                }}
              >
                Memory
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  padding: "3px 8px",
                  borderRadius: 4,
                  background: "#1B1F29",
                  border: "1px solid #2D3343",
                  color: "#D1D5DB",
                }}
              >
                🪲 Interrupts
              </span>
            </div>
          </div>

          {/* Minimalist SVG Graph Canvas */}
          <svg
            viewBox="0 0 430 456"
            style={{
              width: "100%",
              maxWidth: 430,
              height: "auto",
              margin: "0 auto",
              userSelect: "none",
              cursor: "default",
            }}
            aria-label={`LangGraph Studio Graph for ${activeScout.name}`}
          >
            <defs>
              <marker
                id="lg-studio-arrow-white"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#D1D5DB" />
              </marker>
              <marker
                id="lg-studio-arrow-green"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#4ADE80" />
              </marker>
              <marker
                id="lg-studio-arrow-amber"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#D97706" />
              </marker>
              <marker
                id="lg-studio-arrow-muted"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="4.5"
                markerHeight="4.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#4B5563" />
              </marker>
            </defs>

            {/* 1. __start__ -> perceive_and_claim_goal */}
            <path
              d="M 210 46 L 210 66"
              fill="none"
              stroke="#D1D5DB"
              strokeWidth={1.4}
              markerEnd="url(#lg-studio-arrow-white)"
            />

            {/* 2. perceive_and_claim_goal -> barrier_detector_router (conditional proceed) */}
            <path
              d="M 210 100 L 210 122"
              fill="none"
              stroke="#A3E635"
              strokeWidth={1.4}
              strokeDasharray="3 2"
              markerEnd="url(#lg-studio-arrow-green)"
            />

            {/* 3. perceive_and_claim_goal -> __end__ (conditional short-circuit on discarded) */}
            <path
              d="M 300 84 C 424 84, 424 431, 267 431"
              fill="none"
              stroke="#4B5563"
              strokeWidth={1.1}
              strokeDasharray="3 3"
              markerEnd="url(#lg-studio-arrow-muted)"
            />

            {/* 4. barrier_detector_router -> 3 Conditional Branches */}
            <path
              d="M 165 156 C 130 168, 95 170, 74 182"
              fill="none"
              stroke={
                activeBarrierRoute === "open_flow_probe" ? "#4ADE80" : "#4B5563"
              }
              strokeWidth={activeBarrierRoute === "open_flow_probe" ? 1.5 : 1.1}
              strokeDasharray="3 2"
              markerEnd={
                activeBarrierRoute === "open_flow_probe"
                  ? "url(#lg-studio-arrow-green)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />
            <path
              d="M 210 156 L 215 182"
              fill="none"
              stroke={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? "#4ADE80"
                  : "#4B5563"
              }
              strokeWidth={
                activeBarrierRoute === "slot_or_menu_unblock" ? 1.5 : 1.1
              }
              strokeDasharray="3 2"
              markerEnd={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? "url(#lg-studio-arrow-green)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />
            <path
              d="M 255 156 C 295 168, 335 170, 356 182"
              fill="none"
              stroke={
                activeBarrierRoute === "auth_gate_handoff"
                  ? "#4ADE80"
                  : "#4B5563"
              }
              strokeWidth={
                activeBarrierRoute === "auth_gate_handoff" ? 1.5 : 1.1
              }
              strokeDasharray="3 2"
              markerEnd={
                activeBarrierRoute === "auth_gate_handoff"
                  ? "url(#lg-studio-arrow-green)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />

            {/* 5. 3 Branches -> apply_human_jitter_and_send */}
            <path
              d="M 74 216 C 95 230, 125 232, 150 242"
              fill="none"
              stroke={
                activeBarrierRoute === "open_flow_probe" ? "#D1D5DB" : "#374151"
              }
              strokeWidth={activeBarrierRoute === "open_flow_probe" ? 1.4 : 1.1}
              markerEnd={
                activeBarrierRoute === "open_flow_probe"
                  ? "url(#lg-studio-arrow-white)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />
            <path
              d="M 215 216 L 190 242"
              fill="none"
              stroke={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? "#D1D5DB"
                  : "#374151"
              }
              strokeWidth={
                activeBarrierRoute === "slot_or_menu_unblock" ? 1.4 : 1.1
              }
              markerEnd={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? "url(#lg-studio-arrow-white)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />
            <path
              d="M 356 216 C 320 232, 265 234, 225 242"
              fill="none"
              stroke={
                activeBarrierRoute === "auth_gate_handoff"
                  ? "#D1D5DB"
                  : "#374151"
              }
              strokeWidth={
                activeBarrierRoute === "auth_gate_handoff" ? 1.4 : 1.1
              }
              markerEnd={
                activeBarrierRoute === "auth_gate_handoff"
                  ? "url(#lg-studio-arrow-white)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />

            {/* 6. apply_human_jitter_and_send <-> native_gate_micro_unblock (just like coder <-> tools in Studio!) */}
            <path
              d="M 272 254 C 278 249, 282 249, 286 254"
              fill="none"
              stroke={
                coherentExchange.hasNativeMicroUnblock ? "#4ADE80" : "#4B5563"
              }
              strokeWidth={1.3}
              strokeDasharray="3 2"
              markerEnd={
                coherentExchange.hasNativeMicroUnblock
                  ? "url(#lg-studio-arrow-green)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />
            <path
              d="M 353 276 C 330 294, 275 296, 245 302"
              fill="none"
              stroke={
                coherentExchange.hasNativeMicroUnblock ? "#D97706" : "#374151"
              }
              strokeWidth={1.2}
              markerEnd={
                coherentExchange.hasNativeMicroUnblock
                  ? "url(#lg-studio-arrow-amber)"
                  : "url(#lg-studio-arrow-muted)"
              }
            />

            {/* 7. apply_human_jitter_and_send -> reflect_and_evaluate_goal */}
            <path
              d="M 188 276 L 204 302"
              fill="none"
              stroke="#4ADE80"
              strokeWidth={1.4}
              strokeDasharray="3 2"
              markerEnd="url(#lg-studio-arrow-green)"
            />

            {/* 8. reflect_and_evaluate_goal -> persist_turn_to_honeycomb */}
            <path
              d="M 210 336 L 210 358"
              fill="none"
              stroke="#D1D5DB"
              strokeWidth={1.4}
              markerEnd="url(#lg-studio-arrow-white)"
            />

            {/* 9. persist_turn_to_honeycomb -> __end__ */}
            <path
              d="M 210 392 L 210 414"
              fill="none"
              stroke="#4ADE80"
              strokeWidth={1.4}
              strokeDasharray="3 2"
              markerEnd="url(#lg-studio-arrow-green)"
            />

            {/* 10. persist_turn_to_honeycomb -> perceive_and_claim_goal (episodic loop) */}
            <path
              d="M 120 376 C 4 376, 4 84, 118 84"
              fill="none"
              stroke="#4B5563"
              strokeWidth={1.2}
              strokeDasharray="3 3"
              markerEnd="url(#lg-studio-arrow-muted)"
            />

            {/* Render all 11 minimal nodes */}
            {Object.keys(STUDIO_NODE_POSITIONS).map((nodeId) =>
              renderStudioNode(nodeId)
            )}
          </svg>

          {/* Studio Bottom Input Bar */}
          <div
            style={{
              background: "#14171F",
              border: "1px solid #232834",
              borderRadius: 6,
              padding: "6px 10px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              fontSize: 10.5,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            }}
          >
            <span style={{ color: "#9CA3AF" }}>
              Persona:{" "}
              <strong style={{ color: "#E5E7EB" }}>
                {slotProfile.fullName}
              </strong>{" "}
              ({slotProfile.cpfFormatted})
            </span>
            <span
              style={{
                padding: "1px 6px",
                borderRadius: 4,
                background: "#1F2430",
                color: "#6EE7B7",
                fontSize: 10,
              }}
            >
              {slotProfile.cep} · {slotProfile.voltage}
            </span>
          </div>
        </div>

        {/* COLUMN 2: TURNS Execution Waterfall (Exact LangGraph Studio Center Pane) */}
        <div
          style={{
            background: "#111319",
            borderRight: "1px solid #1F242D",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* TURNS Header */}
          <div
            style={{
              padding: "8px 12px",
              borderBottom: "1px solid #1F242D",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 11,
              fontWeight: 700,
              color: "#9CA3AF",
              letterSpacing: "0.04em",
            }}
          >
            <span>TURNS</span>
            <span
              style={{
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                fontSize: 10,
                color: "#6B7280",
              }}
            >
              {totalTurnCount} {totalTurnCount === 1 ? "turn" : "turns"}
            </span>
          </div>

          {/* Active Turn Summary Banner */}
          <div
            style={{
              padding: "8px 12px",
              background: "#16302B",
              borderBottom: "1px solid #1F423B",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11, color: "#4ADE80" }}>⚡</span>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: "#ECFDF5",
                }}
              >
                Turn {Math.max(1, totalTurnCount)}
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  padding: "1px 6px",
                  borderRadius: 4,
                  background: "rgba(0, 0, 0, 0.35)",
                  color: "#A7F3D0",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                }}
              >
                ⏱ {totalSeconds}s
              </span>
            </div>
            <span
              style={{
                fontSize: 10,
                padding: "1px 6px",
                borderRadius: 4,
                background: "#0E1015",
                border: "1px solid #2D3748",
                color: "#D1D5DB",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              }}
            >
              {activeScout.jitter}
            </span>
          </div>

          {/* Time Ruler */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              padding: "4px 12px",
              borderBottom: "1px solid #1B1F28",
              fontSize: 9.5,
              color: "#6B7280",
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              textAlign: "center",
            }}
          >
            <span>{(totalSeconds * 0.33).toFixed(1)}s</span>
            <span>{(totalSeconds * 0.66).toFixed(1)}s</span>
            <span>{totalSeconds.toFixed(1)}s</span>
          </div>

          {/* Waterfall Trace Rows */}
          <div
            style={{
              padding: "8px 10px",
              display: "flex",
              flexDirection: "column",
              gap: 7,
              flex: 1,
            }}
          >
            {waterfallSteps.map((step) => (
              <div
                key={step.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 3,
                  paddingLeft: step.indent * 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 10.2,
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                    color: "#D1D5DB",
                  }}
                >
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {step.icon} {step.label}
                  </span>
                  <span style={{ color: "#9CA3AF", flexShrink: 0 }}>
                    {step.durationS.toFixed(2)}s
                  </span>
                </div>
                <div
                  style={{
                    width: "100%",
                    height: 12,
                    borderRadius: 3,
                    background: "#171A23",
                    position: "relative",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      left: `${step.startPct}%`,
                      width: `${Math.max(4, step.widthPct)}%`,
                      top: 0,
                      bottom: 0,
                      borderRadius: 3,
                      background: step.barColor,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* COLUMN 3: Run | Feedback | Metadata & Raw Input / Output JSON Inspector */}
        <div
          style={{
            background: "#0E1015",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Tabs Header */}
          <div
            style={{
              padding: "6px 12px",
              borderBottom: "1px solid #1F242D",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {(
                [
                  { id: "run", label: "Run" },
                  { id: "feedback", label: "Feedback" },
                  { id: "metadata", label: "Metadata" },
                ] as const
              ).map((tab) => {
                const active = inspectorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectorTab(tab.id)}
                    style={{
                      background: "transparent",
                      border: "none",
                      borderBottom: active
                        ? "2px solid #0EA5E9"
                        : "2px solid transparent",
                      padding: "4px 2px",
                      fontSize: 11.5,
                      fontWeight: active ? 700 : 500,
                      color: active ? "#F3F4F6" : "#9CA3AF",
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <span
              style={{
                fontSize: 10,
                padding: "2px 6px",
                borderRadius: 4,
                background: "#132A24",
                color: "#6EE7B7",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              }}
            >
              ID: {activeScout.name}
            </span>
          </div>

          {inspectorTab === "run" && (
            <div
              style={{
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                gap: 10,
                flex: 1,
              }}
            >
              {/* Raw Input JSON */}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#D1D5DB",
                  }}
                >
                  <span>Raw Input ⌄</span>
                  <span
                    style={{
                      fontSize: 9.5,
                      color: "#6B7280",
                      fontFamily:
                        "ui-monospace, SFMono-Regular, Menlo, monospace",
                    }}
                  >
                    JSON · RAW
                  </span>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: "8px 10px",
                    borderRadius: 6,
                    background: "#090B0E",
                    border: "1px solid #1E222B",
                    color: "#A3E635",
                    fontSize: 10.2,
                    lineHeight: 1.4,
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                    maxHeight: 190,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {rawInputJson}
                </pre>
              </div>

              {/* Raw Output JSON */}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#D1D5DB",
                  }}
                >
                  <span>Output ⌄</span>
                  <span
                    style={{
                      fontSize: 9.5,
                      color: "#6B7280",
                      fontFamily:
                        "ui-monospace, SFMono-Regular, Menlo, monospace",
                    }}
                  >
                    {gateState} · R=
                    {banditReward >= 0 ? `+${banditReward}` : banditReward}
                  </span>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: "8px 10px",
                    borderRadius: 6,
                    background: "#090B0E",
                    border: "1px solid #1E222B",
                    color: "#6EE7B7",
                    fontSize: 10.2,
                    lineHeight: 1.4,
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                    maxHeight: 195,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {rawOutputJson}
                </pre>
              </div>
            </div>
          )}

          {inspectorTab === "feedback" && (
            <div
              style={{
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                fontSize: 11,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              }}
            >
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#141821",
                  border: "1px solid #232938",
                }}
              >
                <div style={{ color: "#9CA3AF", fontSize: 10 }}>
                  GATE CLASSIFIER &amp; BANDIT REWARD
                </div>
                <div
                  style={{
                    color: "#4ADE80",
                    fontWeight: 700,
                    marginTop: 4,
                  }}
                >
                  {gateState} · R_t ={" "}
                  {banditReward >= 0 ? `+${banditReward}` : banditReward}
                </div>
              </div>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#141821",
                  border: "1px solid #232938",
                }}
              >
                <div style={{ color: "#9CA3AF", fontSize: 10 }}>
                  BARRIER ROUTER DECISION
                </div>
                <div
                  style={{
                    color: "#FBBF24",
                    fontWeight: 700,
                    marginTop: 4,
                  }}
                >
                  {activeBarrierRoute} ({detectedBarrierKind})
                </div>
              </div>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#141821",
                  border: "1px solid #232938",
                }}
              >
                <div style={{ color: "#9CA3AF", fontSize: 10 }}>
                  GOLDFISH CONVERGENCE JUDGE
                </div>
                <div
                  style={{
                    color: "#E5E7EB",
                    marginTop: 4,
                  }}
                >
                  Zero-Context Guardrail Ativo · Short-Term Memory ≤ 4 msgs
                </div>
              </div>
            </div>
          )}

          {inspectorTab === "metadata" && (
            <div
              style={{
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: 6,
                fontSize: 10.5,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              }}
            >
              <div style={{ color: "#9CA3AF" }}>
                Graph Source:{" "}
                <strong style={{ color: "#F3F4F6" }}>
                  ScoutAgentRuntime.graph.get_graph().to_json()
                </strong>
              </div>
              <div style={{ color: "#9CA3AF" }}>
                Stage Bound:{" "}
                <strong style={{ color: "#F3F4F6" }}>
                  {boundFlower?.name ?? activeScout.activity}
                </strong>
              </div>
              <div style={{ color: "#9CA3AF" }}>
                Persona:{" "}
                <strong style={{ color: "#F3F4F6" }}>
                  {slotProfile.fullName}
                </strong>
              </div>
              <div style={{ color: "#9CA3AF" }}>
                Mod-11 CPF:{" "}
                <strong style={{ color: "#F3F4F6" }}>
                  {slotProfile.cpfFormatted}
                </strong>
              </div>
              <div style={{ color: "#9CA3AF" }}>
                CEP / Cidade:{" "}
                <strong style={{ color: "#F3F4F6" }}>
                  {slotProfile.cep} ({slotProfile.city})
                </strong>
              </div>
              <div style={{ color: "#9CA3AF" }}>
                Tensão / Orçamento:{" "}
                <strong style={{ color: "#F3F4F6" }}>
                  {slotProfile.voltage} · {slotProfile.budgetRange}
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      )}

      {viewMode === "live" && (
        <div style={{ display: "flex", flexDirection: "column", width: "100%", background: "#ffffff" }}>
          {/* Live Studio Sub-Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "8px 12px",
              background: "#f8fafc",
              borderBottom: "1px solid #e2e8f0",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  display: "inline-block",
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: studioStatus?.running ? "#10b981" : "#f59e0b",
                }}
              />
              <span style={{ fontSize: 11, fontWeight: 600, color: "#334155" }}>
                {studioStatus?.running ? "LangGraph Daemon Ativo (:2024)" : "Conectando ao daemon local :2024..."}
              </span>
              <span
                style={{
                  fontSize: 10,
                  padding: "2px 6px",
                  borderRadius: 4,
                  background: "#e2e8f0",
                  color: "#475569",
                  fontFamily: "ui-monospace, monospace",
                }}
              >
                Thread: {canonicalThreadId.slice(0, 8)}...{canonicalThreadId.slice(-4)}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                onClick={() => void syncThreadAndEnsureDaemon(true)}
                disabled={isSyncing}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: isSyncing ? "wait" : "pointer",
                  background: "#0284c7",
                  color: "#ffffff",
                  border: "none",
                }}
              >
                {isSyncing ? "Sincronizando..." : "▶ Executar Turno"}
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
                ↗ Abrir em Nova Aba
              </a>
              <button
                type="button"
                onClick={() => setViewMode("native")}
                style={{
                  padding: "4px 9px",
                  borderRadius: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  background: "#f1f5f9",
                  color: "#334155",
                  border: "1px solid #cbd5e1",
                  cursor: "pointer",
                }}
              >
                Voltar para Blueprint
              </button>
            </div>
          </div>

          {/* Iframe with loading overlay */}
          <div style={{ position: "relative", width: "100%", height: "clamp(600px, 70vh, 780px)", background: "#ffffff" }}>
            {iframeLoading && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "#ffffff",
                  gap: 12,
                  zIndex: 2,
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    border: "3px solid #e2e8f0",
                    borderTopColor: "#0284c7",
                    animation: "spin 1s linear infinite",
                  }}
                />
                <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
                  Conectando ao LangGraph Studio Live (:2024)...
                </span>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>
                  Se demorar ou ficar em branco, clique no botão abaixo para usar o visualizador determinístico.
                </span>
                <button
                  type="button"
                  onClick={() => setViewMode("native")}
                  style={{
                    fontSize: 11,
                    color: "#0284c7",
                    background: "none",
                    border: "none",
                    textDecoration: "underline",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  Alternar para Native Blueprint (Instantâneo)
                </button>
              </div>
            )}
            <iframe
              key={`${activeScout.id}-${canonicalThreadId}-${iframeKey}`}
              src={embeddedIframeSrc}
              title={`LangGraph Studio - ${activeScout.name}`}
              onLoad={() => setIframeLoading(false)}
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
      )}

    </div>
  );
};

export default ScoutLangGraphBlueprint;
