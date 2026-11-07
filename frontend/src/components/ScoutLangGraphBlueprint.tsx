import React, { useMemo } from "react";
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
  selectedBeeId: string;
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

interface ScoutHarnessNodeSpec {
  id: string;
  stepCode: string;
  label: string;
  methodSignature: string;
  harnessPrimitive: string;
  stateReadsWrites: string;
  fill: string;
  stroke: string;
  textColor: string;
  badgeText: string;
  badgeBg: string;
}

const BlueprintBeePixelIcon: React.FC<{
  size?: number;
  active?: boolean;
}> = ({ size = 14, active = true }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 12 12"
    style={{ imageRendering: "pixelated", flexShrink: 0 }}
    aria-hidden="true"
  >
    <rect x="3" y="1" width="2" height="2" fill="#E2E8F0" />
    <rect x="7" y="1" width="2" height="2" fill="#E2E8F0" />
    <rect
      x="2"
      y="3"
      width="8"
      height="5"
      fill={active ? "#F59E0B" : "#94A3B8"}
    />
    <rect x="4" y="3" width="1" height="5" fill="#1E293B" />
    <rect x="7" y="3" width="1" height="5" fill="#1E293B" />
    <rect x="9" y="4" width="1" height="1" fill="#FFFFFF" />
  </svg>
);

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

/**
 * Exact compiled 9-node StateGraph(ScoutSessionState) in
 * `ScoutAgentRuntime._build_graph` (agents_swarm/scouts/graph.py)
 */
const SCOUT_GRAPH_NODES: Record<string, ScoutHarnessNodeSpec> = {
  perceive_and_claim_goal: {
    id: "perceive_and_claim_goal",
    stepCode: "1",
    label: "perceive_and_claim_goal",
    methodSignature: "Node 1 · Scope Lock, Task Claim & Ephemeral Context Wipe",
    harnessPrimitive: "IdempotencyGuard · UCB1 Bandit · ContextWipe",
    stateReadsWrites:
      "target_scope_hash → claimed_task_id, active_strategy_arm, short-term messages (≤4) ou __end__ se descartado",
    fill: "#F3E8FF",
    stroke: "#7C3AED",
    textColor: "#5B21B6",
    badgeText: "NODE 1",
    badgeBg: "#7C3AED",
  },
  barrier_detector_router: {
    id: "barrier_detector_router",
    stepCode: "2",
    label: "barrier_detector_router",
    methodSignature: "Node 2 · Conditional Edge Router (classify_barrier_route)",
    harnessPrimitive: "classify_barrier_route · add_conditional_edges",
    stateReadsWrites:
      "last_target_reply + active_stage_id → barrier_route ∈ {open_flow, slot_unblock, auth_handoff}",
    fill: "#ECFDF5",
    stroke: "#059669",
    textColor: "#065F46",
    badgeText: "ROUTER",
    badgeBg: "#059669",
  },
  open_flow_probe: {
    id: "open_flow_probe",
    stepCode: "2A",
    label: "open_flow_probe",
    methodSignature: "Branch 2A · Open Scope Dialogue (Zero Synthetic Slots)",
    harnessPrimitive: "Bandit Probe · Sem Slots",
    stateReadsWrites:
      "TACTICAL_BANDIT_POOL_PT (sem gerador de CPF/CEP) → messages[-1] (role='scout')",
    fill: "#ECFDF5",
    stroke: "#10B981",
    textColor: "#065F46",
    badgeText: "2A · OPEN",
    badgeBg: "#10B981",
  },
  slot_or_menu_unblock: {
    id: "slot_or_menu_unblock",
    stepCode: "2B",
    label: "slot_or_menu_unblock",
    methodSignature: "Branch 2B · Reactive Slot & Native Menu Unblocker",
    harnessPrimitive: "Mod-11 CPF · CEP · Menu",
    stateReadsWrites:
      "resolve_scout_slot_profile + _build_contextual_bridge → destrava CPF/CEP/Menu sob demanda",
    fill: "#FEF3C7",
    stroke: "#D97706",
    textColor: "#92400E",
    badgeText: "2B · SLOT",
    badgeBg: "#D97706",
  },
  auth_gate_handoff: {
    id: "auth_gate_handoff",
    stepCode: "2C",
    label: "auth_gate_handoff",
    methodSignature: "Branch 2C · Hard Auth Gate & Counterfactual Bypass",
    harnessPrimitive: "Guest Bypass · Handoff",
    stateReadsWrites:
      "COUNTERFACTUAL_BYPASS + delegação para Scout autenticada ao bater em barreira dura",
    fill: "#FCE7F3",
    stroke: "#DB2777",
    textColor: "#9D174D",
    badgeText: "2C · AUTH",
    badgeBg: "#DB2777",
  },
  apply_human_jitter_and_send: {
    id: "apply_human_jitter_and_send",
    stepCode: "3",
    label: "apply_human_jitter_and_send",
    methodSignature: "Node 3 · Biomimetic Cadence & WAHA Transport Dispatch",
    harnessPrimitive: "HumanJitterEngine · WAHA Live Transport",
    stateReadsWrites:
      "reading/thinking/composing + WAHA Transport → RawTurnResponse + detect_native_whatsapp_gate",
    fill: "#FFFBEB",
    stroke: "#D97706",
    textColor: "#92400E",
    badgeText: "NODE 3",
    badgeBg: "#D97706",
  },
  native_gate_micro_unblock: {
    id: "native_gate_micro_unblock",
    stepCode: "3B",
    label: "native_gate_micro_unblock",
    methodSignature: "Conditional Node 3B · 2-Step Native Gate Micro-Unblock",
    harnessPrimitive: "Auto-Click Opt-In / Name",
    stateReadsWrites:
      "record_blocker_learning + 2º turno imediato ('Aceito' / Nome) → resposta combinada",
    fill: "#FFF7ED",
    stroke: "#EA580C",
    textColor: "#9A3412",
    badgeText: "3B · 2-STEP",
    badgeBg: "#EA580C",
  },
  reflect_and_evaluate_goal: {
    id: "reflect_and_evaluate_goal",
    stepCode: "4",
    label: "reflect_and_evaluate_goal",
    methodSignature: "Node 4 · Gate Classifier, Goldfish Judge & Bandit Reward",
    harnessPrimitive: "GateClassifier · GoldfishJudge · Reward R_t",
    stateReadsWrites:
      "response_received → gate_state, goldfish_verdict (Zero-Context), bandit_reward R_t ∈ [-1, +1]",
    fill: "#EFF6FF",
    stroke: "#2563EB",
    textColor: "#1E40AF",
    badgeText: "NODE 4",
    badgeBg: "#2563EB",
  },
  persist_turn_to_honeycomb: {
    id: "persist_turn_to_honeycomb",
    stepCode: "5",
    label: "persist_turn_to_honeycomb",
    methodSignature: "Node 5 · SQLite WAL Ledger, Task Handoff & Double-ACK",
    harnessPrimitive: "SQLite WAL · FlowerSync · Double-ACK",
    stateReadsWrites:
      "TurnRecord + sync_garden_flower + AUTH_GATE_HANDOFF + HoneycombEnvelope → turn_index + 1",
    fill: "#ECFDF5",
    stroke: "#007A53",
    textColor: "#005A3C",
    badgeText: "NODE 5",
    badgeBg: "#007A53",
  },
};

const PIPELINE_STEPS_ORDER: ScoutHarnessNodeSpec[] = [
  SCOUT_GRAPH_NODES.perceive_and_claim_goal,
  SCOUT_GRAPH_NODES.barrier_detector_router,
  SCOUT_GRAPH_NODES.open_flow_probe,
  SCOUT_GRAPH_NODES.slot_or_menu_unblock,
  SCOUT_GRAPH_NODES.auth_gate_handoff,
  SCOUT_GRAPH_NODES.apply_human_jitter_and_send,
  SCOUT_GRAPH_NODES.reflect_and_evaluate_goal,
  SCOUT_GRAPH_NODES.persist_turn_to_honeycomb,
];

/**
 * Mirrors `ScoutAgentRuntime.resolve_scout_slot_profile` from `agents_swarm/scouts/graph.py`
 * so the UI displays the exact deterministic Mod-11 CPF and slot fixtures bound to each Scout.
 */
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

/**
 * Mirrors `ScoutAgentRuntime.classify_barrier_route` from `agents_swarm/scouts/graph.py`
 * so the SVG highlights the exact conditional branch active for the inspected Scout.
 */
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

/**
 * Ensures the displayed Prompt and Resposta always belong to the exact same turn,
 * preventing stale `agentQuote` mismatches when the latest turn timed out (`AWAITING_ASYNC_REPLY`).
 */
function resolveCoherentTurnExchange(
  latestScoutTurn: TurnRecord | null,
  boundFlower: PixelGardenFlower | undefined,
  allRecentTurns: TurnRecord[]
): {
  promptSent: string;
  responseReceived: string;
  rttMs: number;
  turnCount: number;
  hasNativeMicroUnblock: boolean;
} {
  if (latestScoutTurn) {
    return {
      promptSent: latestScoutTurn.prompt_sent,
      responseReceived: latestScoutTurn.response_received,
      rttMs: latestScoutTurn.raw_rtt_ms,
      turnCount: Math.max(1, latestScoutTurn.turn_index + 1),
      hasNativeMicroUnblock: Boolean(
        latestScoutTurn.unblock_action_taken ||
          latestScoutTurn.response_received.includes("[Auto-Unblock")
      ),
    };
  }

  // Check if any turn in recentTurns matches the flower's promptSent
  if (boundFlower?.promptSent) {
    const matchedByPrompt = allRecentTurns.find(
      (t) => t.prompt_sent.trim() === boundFlower.promptSent?.trim()
    );
    if (matchedByPrompt) {
      return {
        promptSent: matchedByPrompt.prompt_sent,
        responseReceived: matchedByPrompt.response_received,
        rttMs: matchedByPrompt.raw_rtt_ms,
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

  // Detect if fPrompt and fQuote are from different domains (e.g. Smartphone prompt vs Brushless drill quote after a timeout turn)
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
      turnCount: Math.max(1, boundFlower?.evidenceCount ?? 1),
      hasNativeMicroUnblock: fQuote.includes("[Auto-Unblock"),
    };
  }

  return {
    promptSent: "Aguardando execução de turno por esta Scout.",
    responseReceived:
      boundFlower?.summary || "Aguardando resposta do canal alvo.",
    rttMs: fRtt,
    turnCount: 0,
    hasNativeMicroUnblock: false,
  };
}

export const ScoutLangGraphBlueprint: React.FC<
  ScoutLangGraphBlueprintProps
> = ({
  flowers,
  bees,
  colonyBees,
  recentTurns,
  selectedBeeId,
  onSelectBee,
  onSelectFlower,
}) => {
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

  const renderStaticHarnessNode = (
    node: ScoutHarnessNodeSpec,
    x: number,
    y: number,
    width: number,
    height: number,
    options?: {
      highlighted?: boolean;
      dimmed?: boolean;
      compactFont?: boolean;
    }
  ) => {
    const highlighted = options?.highlighted ?? false;
    const dimmed = options?.dimmed ?? false;
    const compactFont = options?.compactFont ?? false;
    const badgeWidth = Math.max(46, node.badgeText.length * 5.8 + 10);

    return (
      <g
        key={node.id}
        style={{
          cursor: "default",
          pointerEvents: "none",
          opacity: dimmed ? 0.68 : 1,
        }}
      >
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx={11}
          fill={node.fill}
          stroke={node.stroke}
          strokeWidth={highlighted ? 2.4 : 1.6}
        />

        {/* Node function name */}
        <text
          x={x + width / 2}
          y={y + 19}
          textAnchor="middle"
          fontSize={compactFont ? "10.5" : "11.5"}
          fontWeight="800"
          fill={node.textColor}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {node.label}
        </text>

        {/* Inner primitive pill sized to guarantee zero text overflow */}
        <rect
          x={x + 8}
          y={y + height - 20}
          width={width - 16}
          height={15}
          rx={7}
          fill="#FFFFFF"
          stroke={node.stroke}
          strokeWidth={0.9}
        />
        <text
          x={x + width / 2}
          y={y + height - 9.5}
          textAnchor="middle"
          fontSize={compactFont ? "8" : "8.5"}
          fontWeight="700"
          fill="#334155"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {node.harnessPrimitive}
        </text>

        {/* Top-Right Step Badge */}
        <g transform={`translate(${x + width - badgeWidth - 6}, ${y - 8})`}>
          <rect
            x={0}
            y={0}
            width={badgeWidth}
            height={15}
            rx={7.5}
            fill={node.badgeBg}
          />
          <text
            x={badgeWidth / 2}
            y={10.5}
            textAnchor="middle"
            fontSize="7.8"
            fontWeight="800"
            fill="#FFFFFF"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {node.badgeText}
          </text>
        </g>
      </g>
    );
  };

  return (
    <div
      className="hf-composer-card"
      data-testid="scout-langgraph-blueprint"
      style={{
        marginTop: 6,
        gap: 12,
        background: "#FDFCF8",
        border: "1px solid rgba(25, 25, 24, 0.12)",
      }}
    >
      {/* HEADER: Title + Engine Badge + Scout Selector Pills */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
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
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: "rgba(124, 58, 237, 0.12)",
              border: "1px solid rgba(124, 58, 237, 0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 11,
              fontWeight: 800,
              color: "#6D28D9",
              fontFamily: "var(--font-mono)",
            }}
          >
            LG
          </div>
          <span className="hf-section-title" style={{ fontSize: 15 }}>
            Scout LangGraph Blueprint
          </span>

          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: "2px 9px",
              borderRadius: 999,
              background: "rgba(124, 58, 237, 0.10)",
              color: "#5B21B6",
              fontFamily: "var(--font-mono)",
            }}
          >
            StateGraph(ScoutSessionState) · 9 Nós &amp; 4 Conditional Edges
          </span>

          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: "2px 9px",
              borderRadius: 999,
              background: "rgba(0, 122, 83, 0.12)",
              color: "#005A3C",
              fontFamily: "var(--font-mono)",
            }}
          >
            Rota Ativa: {activeBarrierRoute}
          </span>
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
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              color: "var(--ink3)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Scout Inspecionada:
          </span>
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
                  gap: 5,
                  padding: "3px 9px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: "var(--font-mono)",
                  cursor: "pointer",
                  border: isSelected
                    ? "1.5px solid #007A53"
                    : "1px solid rgba(25, 25, 24, 0.16)",
                  background: isSelected
                    ? "rgba(0, 122, 83, 0.12)"
                    : "#FFFFFF",
                  color: isSelected ? "#005A3C" : "var(--ink)",
                }}
                title={`Visualizar grafo compilado e harness determinístico de ${scout.name}`}
              >
                <BlueprintBeePixelIcon
                  size={12}
                  active={scout.state === "ACTIVE_EXTERNAL" || isSelected}
                />
                <span>{scout.name}</span>
                <span style={{ color: "var(--ink3)", fontWeight: 600 }}>
                  · {scout.activity || scout.role}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MAIN TWO-COLUMN LAYOUT: Left Compiled StateGraph SVG + Right Deterministic Harness Inspector */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(380px, 1.32fr) minmax(300px, 1fr)",
          gap: 14,
          alignItems: "start",
        }}
      >
        {/* LEFT: Purely Visual/Informative StateGraph(ScoutSessionState) SVG matching _build_graph 100% */}
        <div
          style={{
            borderRadius: 12,
            border: "1px solid rgba(25, 25, 24, 0.12)",
            background:
              "radial-gradient(rgba(25, 25, 24, 0.08) 1px, transparent 1px) 0 0 / 16px 16px, #FFFFFF",
            padding: "10px 8px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            cursor: "default",
          }}
        >
          <svg
            viewBox="0 0 680 650"
            style={{
              width: "100%",
              maxWidth: 680,
              height: "auto",
              overflow: "visible",
              userSelect: "none",
              cursor: "default",
            }}
            aria-label={`LangGraph StateGraph for ${activeScout.name}`}
          >
            <defs>
              <marker
                id="scout-lg-arrow-slate"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#64748B" />
              </marker>
              <marker
                id="scout-lg-arrow-green"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#007A53" />
              </marker>
              <marker
                id="scout-lg-arrow-amber"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#D97706" />
              </marker>
              <marker
                id="scout-lg-arrow-purple"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#7C3AED" />
              </marker>
              <marker
                id="scout-lg-arrow-blue"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#2563EB" />
              </marker>
              <marker
                id="scout-lg-arrow-pink"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#DB2777" />
              </marker>
            </defs>

            {/* __start__ */}
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={275}
                y={6}
                width={130}
                height={26}
                rx={13}
                fill="#F8FAFC"
                stroke="#64748B"
                strokeWidth={1.5}
              />
              <text
                x={340}
                y={23}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#334155"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                __start__
              </text>
            </g>

            {/* Edge: __start__ -> perceive_and_claim_goal */}
            <line
              x1={340}
              y1={32}
              x2={340}
              y2={52}
              stroke="#7C3AED"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-purple)"
            />

            {/* NODE 1: perceive_and_claim_goal */}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.perceive_and_claim_goal,
              165,
              54,
              350,
              48
            )}

            {/* Conditional Edge 1 (_route_after_perceive): "proceed" -> barrier_detector_router */}
            <line
              x1={340}
              y1={102}
              x2={340}
              y2={132}
              stroke="#059669"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-green)"
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={286}
                y={108}
                width={108}
                height={15}
                rx={7.5}
                fill="#ECFDF5"
                stroke="#059669"
                strokeWidth={0.9}
              />
              <text
                x={340}
                y={118.5}
                textAnchor="middle"
                fontSize="7.8"
                fontWeight="800"
                fill="#065F46"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                &quot;proceed&quot; (lock ok)
              </text>
            </g>

            {/* NODE 2: barrier_detector_router */}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.barrier_detector_router,
              165,
              134,
              350,
              48
            )}

            {/* Conditional Edge 2 (_route_from_barrier_detector) -> 3 Specialized Branches */}
            {/* Branch 2A Edge: barrier_detector_router -> open_flow_probe */}
            <path
              d="M 245 182 C 210 202, 145 202, 122 226"
              fill="none"
              stroke={
                activeBarrierRoute === "open_flow_probe" ? "#059669" : "#94A3B8"
              }
              strokeWidth={activeBarrierRoute === "open_flow_probe" ? 2.2 : 1.4}
              strokeDasharray={
                activeBarrierRoute === "open_flow_probe" ? undefined : "4 3"
              }
              markerEnd={
                activeBarrierRoute === "open_flow_probe"
                  ? "url(#scout-lg-arrow-green)"
                  : "url(#scout-lg-arrow-slate)"
              }
            />
            {/* Branch 2B Edge: barrier_detector_router -> slot_or_menu_unblock */}
            <line
              x1={340}
              y1={182}
              x2={340}
              y2={226}
              stroke={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? "#D97706"
                  : "#94A3B8"
              }
              strokeWidth={
                activeBarrierRoute === "slot_or_menu_unblock" ? 2.2 : 1.4
              }
              strokeDasharray={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? undefined
                  : "4 3"
              }
              markerEnd={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? "url(#scout-lg-arrow-amber)"
                  : "url(#scout-lg-arrow-slate)"
              }
            />
            {/* Branch 2C Edge: barrier_detector_router -> auth_gate_handoff */}
            <path
              d="M 435 182 C 470 202, 535 202, 558 226"
              fill="none"
              stroke={
                activeBarrierRoute === "auth_gate_handoff"
                  ? "#DB2777"
                  : "#94A3B8"
              }
              strokeWidth={
                activeBarrierRoute === "auth_gate_handoff" ? 2.2 : 1.4
              }
              strokeDasharray={
                activeBarrierRoute === "auth_gate_handoff" ? undefined : "4 3"
              }
              markerEnd={
                activeBarrierRoute === "auth_gate_handoff"
                  ? "url(#scout-lg-arrow-pink)"
                  : "url(#scout-lg-arrow-slate)"
              }
            />

            {/* 3 CONDITIONAL UTTERANCE NODES (2A, 2B, 2C) */}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.open_flow_probe,
              24,
              228,
              196,
              48,
              {
                highlighted: activeBarrierRoute === "open_flow_probe",
                dimmed: activeBarrierRoute !== "open_flow_probe",
                compactFont: true,
              }
            )}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.slot_or_menu_unblock,
              242,
              228,
              196,
              48,
              {
                highlighted: activeBarrierRoute === "slot_or_menu_unblock",
                dimmed: activeBarrierRoute !== "slot_or_menu_unblock",
                compactFont: true,
              }
            )}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.auth_gate_handoff,
              460,
              228,
              196,
              48,
              {
                highlighted: activeBarrierRoute === "auth_gate_handoff",
                dimmed: activeBarrierRoute !== "auth_gate_handoff",
                compactFont: true,
              }
            )}

            {/* Convergence Edges from 2A, 2B, 2C -> apply_human_jitter_and_send */}
            <path
              d="M 122 276 C 145 300, 210 302, 255 322"
              fill="none"
              stroke={
                activeBarrierRoute === "open_flow_probe" ? "#D97706" : "#CBD5E1"
              }
              strokeWidth={activeBarrierRoute === "open_flow_probe" ? 2 : 1.3}
              strokeDasharray={
                activeBarrierRoute === "open_flow_probe" ? undefined : "4 3"
              }
              markerEnd="url(#scout-lg-arrow-amber)"
            />
            <line
              x1={340}
              y1={276}
              x2={340}
              y2={322}
              stroke={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? "#D97706"
                  : "#CBD5E1"
              }
              strokeWidth={
                activeBarrierRoute === "slot_or_menu_unblock" ? 2 : 1.3
              }
              strokeDasharray={
                activeBarrierRoute === "slot_or_menu_unblock"
                  ? undefined
                  : "4 3"
              }
              markerEnd="url(#scout-lg-arrow-amber)"
            />
            <path
              d="M 558 276 C 535 300, 470 302, 425 322"
              fill="none"
              stroke={
                activeBarrierRoute === "auth_gate_handoff"
                  ? "#D97706"
                  : "#CBD5E1"
              }
              strokeWidth={activeBarrierRoute === "auth_gate_handoff" ? 2 : 1.3}
              strokeDasharray={
                activeBarrierRoute === "auth_gate_handoff" ? undefined : "4 3"
              }
              markerEnd="url(#scout-lg-arrow-amber)"
            />

            {/* Dashed Harness Container around Node 3 + Conditional Node 3B */}
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={120}
                y={306}
                width={532}
                height={118}
                rx={14}
                fill="rgba(254, 243, 199, 0.22)"
                stroke="#F59E0B"
                strokeWidth={1.3}
                strokeDasharray="6 4"
              />
              <text
                x={300}
                y={318}
                textAnchor="middle"
                fontSize="8.3"
                fontWeight="800"
                fill="#92400E"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                HARNESS BIOMIMÉTICO &amp; CONDITIONAL 2-STEP GATE AUTO-UNBLOCK
              </text>
            </g>

            {/* NODE 3: apply_human_jitter_and_send */}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.apply_human_jitter_and_send,
              135,
              325,
              310,
              48
            )}

            {/* Conditional Edge 3 (_route_after_transport): apply_human_jitter_and_send -> native_gate_micro_unblock */}
            <path
              d="M 445 349 L 474 349"
              fill="none"
              stroke={
                coherentExchange.hasNativeMicroUnblock ? "#EA580C" : "#94A3B8"
              }
              strokeWidth={coherentExchange.hasNativeMicroUnblock ? 2 : 1.4}
              strokeDasharray="4 2"
              markerEnd="url(#scout-lg-arrow-amber)"
            />

            {/* NODE 3B: native_gate_micro_unblock */}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.native_gate_micro_unblock,
              476,
              325,
              166,
              48,
              {
                highlighted: coherentExchange.hasNativeMicroUnblock,
                dimmed: !coherentExchange.hasNativeMicroUnblock,
                compactFont: true,
              }
            )}

            {/* Edge from native_gate_micro_unblock -> reflect_and_evaluate_goal */}
            <path
              d="M 559 373 C 559 415, 480 420, 445 442"
              fill="none"
              stroke={
                coherentExchange.hasNativeMicroUnblock ? "#2563EB" : "#94A3B8"
              }
              strokeWidth={coherentExchange.hasNativeMicroUnblock ? 1.8 : 1.3}
              strokeDasharray="4 3"
              markerEnd="url(#scout-lg-arrow-blue)"
            />

            {/* Direct Edge: apply_human_jitter_and_send ("reflect") -> reflect_and_evaluate_goal */}
            <line
              x1={290}
              y1={373}
              x2={290}
              y2={434}
              stroke="#2563EB"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-blue)"
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={244}
                y={392}
                width={92}
                height={15}
                rx={7.5}
                fill="#EFF6FF"
                stroke="#2563EB"
                strokeWidth={0.9}
              />
              <text
                x={290}
                y={402.5}
                textAnchor="middle"
                fontSize="7.8"
                fontWeight="800"
                fill="#1E40AF"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                &quot;reflect&quot;
              </text>
            </g>

            {/* NODE 4: reflect_and_evaluate_goal */}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.reflect_and_evaluate_goal,
              165,
              436,
              350,
              48
            )}

            {/* Edge: reflect_and_evaluate_goal -> persist_turn_to_honeycomb */}
            <line
              x1={340}
              y1={484}
              x2={340}
              y2={510}
              stroke="#007A53"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-green)"
            />

            {/* NODE 5: persist_turn_to_honeycomb */}
            {renderStaticHarnessNode(
              SCOUT_GRAPH_NODES.persist_turn_to_honeycomb,
              165,
              512,
              350,
              48
            )}

            {/* Conditional Edge 4: _should_continue_episode(state) */}
            <line
              x1={340}
              y1={560}
              x2={340}
              y2={578}
              stroke="#64748B"
              strokeWidth={1.8}
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={225}
                y={578}
                width={230}
                height={22}
                rx={11}
                fill="#F1F5F9"
                stroke="#64748B"
                strokeWidth={1.2}
                strokeDasharray="4 2"
              />
              <text
                x={340}
                y={592.5}
                textAnchor="middle"
                fontSize="9.2"
                fontWeight="700"
                fill="#334155"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                _should_continue_episode(state)
              </text>
            </g>

            {/* Loop Edge: "continue" -> perceive_and_claim_goal */}
            <path
              d="M 225 589 C 8 589, 8 78, 163 78"
              fill="none"
              stroke="#7C3AED"
              strokeWidth={1.8}
              strokeDasharray="5 3"
              markerEnd="url(#scout-lg-arrow-purple)"
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={14}
                y={336}
                width={94}
                height={30}
                rx={8}
                fill="#F3E8FF"
                stroke="#7C3AED"
                strokeWidth={1}
              />
              <text
                x={61}
                y={349}
                textAnchor="middle"
                fontSize="8.3"
                fontWeight="800"
                fill="#5B21B6"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                &quot;continue&quot; ↺
              </text>
              <text
                x={61}
                y={360}
                textAnchor="middle"
                fontSize="7.4"
                fontWeight="600"
                fill="#6D28D9"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                turns_rem &gt; 0
              </text>
            </g>

            {/* Short-Circuit Edge from Node 1 (_route_after_perceive): "discarded" -> __end__ */}
            <path
              d="M 515 78 C 672 78, 672 628, 407 628"
              fill="none"
              stroke="#94A3B8"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              markerEnd="url(#scout-lg-arrow-slate)"
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={556}
                y={132}
                width={106}
                height={30}
                rx={8}
                fill="#F8FAFC"
                stroke="#94A3B8"
                strokeWidth={1}
              />
              <text
                x={609}
                y={145}
                textAnchor="middle"
                fontSize="7.8"
                fontWeight="800"
                fill="#475569"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                &quot;discarded&quot;
              </text>
              <text
                x={609}
                y={156}
                textAnchor="middle"
                fontSize="7.2"
                fontWeight="600"
                fill="#64748B"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                short-circuit → end
              </text>
            </g>

            {/* Edge: _should_continue_episode ("end") -> __end__ */}
            <line
              x1={340}
              y1={600}
              x2={340}
              y2={614}
              stroke="#007A53"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-green)"
            />

            {/* __end__ */}
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={275}
                y={615}
                width={130}
                height={26}
                rx={13}
                fill="#F8FAFC"
                stroke="#64748B"
                strokeWidth={1.5}
              />
              <text
                x={340}
                y={632}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#334155"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                __end__
              </text>
            </g>
          </svg>
        </div>

        {/* RIGHT: Deterministic Harness & ScoutSessionState Inspector */}
        <div
          style={{
            borderRadius: 12,
            border: "1px solid rgba(25, 25, 24, 0.12)",
            background: "#FFFFFF",
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {/* 1. Selected Scout Header */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 8,
              borderBottom: "1px solid rgba(25, 25, 24, 0.08)",
              paddingBottom: 10,
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  flexWrap: "wrap",
                }}
              >
                <BlueprintBeePixelIcon
                  size={16}
                  active={activeScout.state === "ACTIVE_EXTERNAL"}
                />
                <span
                  style={{
                    fontSize: 16,
                    fontWeight: 800,
                    color: "var(--ink)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {activeScout.name}
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background:
                      activeScout.state === "ACTIVE_EXTERNAL"
                        ? "rgba(0, 122, 83, 0.14)"
                        : "rgba(37, 99, 235, 0.12)",
                    color:
                      activeScout.state === "ACTIVE_EXTERNAL"
                        ? "#005A3C"
                        : "#1D4ED8",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {activeScout.state}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink3)", marginTop: 3 }}>
                Etapa vinculada:{" "}
                <strong style={{ color: "var(--ink2)" }}>
                  {boundFlower?.name ?? activeScout.activity}
                </strong>{" "}
                ·{" "}
                <span style={{ fontFamily: "var(--font-mono)" }}>
                  {activeBarrierRoute} ({detectedBarrierKind})
                </span>
              </div>
            </div>

            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                padding: "3px 9px",
                borderRadius: 999,
                background: "rgba(217, 119, 6, 0.14)",
                color: "#92400E",
                fontFamily: "var(--font-mono)",
                whiteSpace: "nowrap",
              }}
            >
              Jitter: {activeScout.jitter.toUpperCase()}
            </span>
          </div>

          {/* 2. Deterministic Slot Profile Card (resolve_scout_slot_profile) */}
          <div
            style={{
              padding: "9px 11px",
              borderRadius: 9,
              background: "#FAF9F5",
              border: "1px solid rgba(25, 25, 24, 0.1)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
              }}
            >
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 800,
                  color: "var(--ink3)",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
              >
                Harness Slot Profile (resolve_scout_slot_profile)
              </span>
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  color:
                    activeBarrierRoute === "open_flow_probe"
                      ? "#475569"
                      : "#005A3C",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {activeBarrierRoute === "open_flow_probe"
                  ? "Sob Demanda (Standby em 2A)"
                  : "Ativo em 2B/2C (Mod-11)"}
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 6,
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color: "var(--ink)",
              }}
            >
              <div>
                <span style={{ color: "var(--ink3)" }}>Persona:</span>{" "}
                <strong>{slotProfile.fullName}</strong>
              </div>
              <div>
                <span style={{ color: "var(--ink3)" }}>CPF:</span>{" "}
                <strong>{slotProfile.cpfFormatted}</strong>
              </div>
              <div>
                <span style={{ color: "var(--ink3)" }}>CEP:</span>{" "}
                <strong>
                  {slotProfile.cep} ({slotProfile.city})
                </strong>
              </div>
              <div>
                <span style={{ color: "var(--ink3)" }}>Tensão/Faixa:</span>{" "}
                <strong>
                  {slotProfile.voltage} · {slotProfile.budgetRange}
                </strong>
              </div>
            </div>
          </div>

          {/* 3. 4-Metric Deterministic Harness Telemetry Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: 8,
            }}
          >
            <div
              style={{
                padding: "7px 9px",
                borderRadius: 8,
                background: "#FAF9F5",
                border: "1px solid rgba(25, 25, 24, 0.08)",
              }}
            >
              <div
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: "var(--ink3)",
                  textTransform: "uppercase",
                }}
              >
                Bandit Strategy Arm
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  color: "#5B21B6",
                  fontFamily: "var(--font-mono)",
                  marginTop: 2,
                }}
              >
                {activeStrategyArm}
              </div>
            </div>

            <div
              style={{
                padding: "7px 9px",
                borderRadius: 8,
                background: "#FAF9F5",
                border: "1px solid rgba(25, 25, 24, 0.08)",
              }}
            >
              <div
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: "var(--ink3)",
                  textTransform: "uppercase",
                }}
              >
                Gate Classifier &amp; Reward
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  color: "#005A3C",
                  fontFamily: "var(--font-mono)",
                  marginTop: 2,
                }}
              >
                {gateState} (R={banditReward >= 0 ? `+${banditReward}` : banditReward})
              </div>
            </div>

            <div
              style={{
                padding: "7px 9px",
                borderRadius: 8,
                background: "#FAF9F5",
                border: "1px solid rgba(25, 25, 24, 0.08)",
              }}
            >
              <div
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: "var(--ink3)",
                  textTransform: "uppercase",
                }}
              >
                Latência RTT / Turnos
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  color: "var(--ink)",
                  fontFamily: "var(--font-mono)",
                  marginTop: 2,
                }}
              >
                {coherentExchange.rttMs > 0
                  ? `${coherentExchange.rttMs}ms`
                  : "Standby"}{" "}
                · {totalTurnCount}{" "}
                {totalTurnCount === 1 ? "turno" : "turnos"}
              </div>
            </div>

            <div
              style={{
                padding: "7px 9px",
                borderRadius: 8,
                background: "#FAF9F5",
                border: "1px solid rgba(25, 25, 24, 0.08)",
              }}
            >
              <div
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: "var(--ink3)",
                  textTransform: "uppercase",
                }}
              >
                Barrier Router / Gate
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  color: blockerType !== "NONE" ? "#B45309" : "#334155",
                  fontFamily: "var(--font-mono)",
                  marginTop: 2,
                }}
              >
                {blockerType !== "NONE" ? blockerType : detectedBarrierKind}
              </div>
            </div>
          </div>

          {/* 4. Compiled Multi-Branch LangGraph Pipeline Specification */}
          <div
            style={{
              padding: "9px 11px",
              borderRadius: 9,
              background: "#FAF9F5",
              border: "1px solid rgba(25, 25, 24, 0.09)",
              display: "flex",
              flexDirection: "column",
              gap: 4.5,
            }}
          >
            <div
              style={{
                fontSize: 9.5,
                fontWeight: 800,
                color: "var(--ink3)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              Topologia Compilada (_build_graph · ScoutSessionState)
            </div>
            {PIPELINE_STEPS_ORDER.map((n) => {
              const isBranchNode =
                n.id === "open_flow_probe" ||
                n.id === "slot_or_menu_unblock" ||
                n.id === "auth_gate_handoff";
              const isInactiveBranch =
                isBranchNode && n.id !== activeBarrierRoute;
              return (
                <div
                  key={n.id}
                  style={{
                    fontSize: 10.5,
                    lineHeight: 1.32,
                    display: "flex",
                    alignItems: "baseline",
                    gap: 6,
                    opacity: isInactiveBranch ? 0.58 : 1,
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontWeight: 800,
                      fontSize: 9.8,
                      color: n.textColor,
                      flexShrink: 0,
                    }}
                  >
                    {n.stepCode}. {n.label}:
                  </span>
                  <span style={{ color: "var(--ink2)", fontSize: 10.2 }}>
                    {n.stateReadsWrites}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 5. Coherent Last Executed Turn by this Scout */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 9,
              background: "#FAF9F5",
              border: "1px solid rgba(25, 25, 24, 0.1)",
              fontSize: 11.5,
              lineHeight: 1.45,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                color: "var(--ink3)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              Último Turno da {activeScout.name} (
              {boundFlower?.name ?? activeScout.activity})
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>Prompt:</strong>{" "}
              <span style={{ color: "var(--ink2)" }}>
                “{coherentExchange.promptSent}”
              </span>
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>Resposta:</strong>{" "}
              <span style={{ color: "var(--ink2)" }}>
                “{coherentExchange.responseReceived}”
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
