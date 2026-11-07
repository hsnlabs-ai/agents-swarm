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

interface ScoutHarnessNodeSpec {
  id: string;
  stepNumber: number;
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
 * Exact 5-node StateGraph(ScoutSessionState) compiled in
 * `ScoutAgentRuntime._build_graph` (agents_swarm/scouts/graph.py)
 */
const SCOUT_GRAPH_NODES: ScoutHarnessNodeSpec[] = [
  {
    id: "perceive_and_claim_goal",
    stepNumber: 1,
    label: "perceive_and_claim_goal",
    methodSignature: "Node 1 · Atomic Scope Lock & Stigmergic Task Claim",
    harnessPrimitive: "IdempotencyGuard.check_and_claim · UCB1 Bandit",
    stateReadsWrites:
      "target_scope_hash → claimed_task_id, active_stage_id, active_strategy_arm",
    fill: "#F3E8FF",
    stroke: "#7C3AED",
    textColor: "#5B21B6",
    badgeText: "NODE 1",
    badgeBg: "#7C3AED",
  },
  {
    id: "prepare_next_utterance",
    stepNumber: 2,
    label: "prepare_next_utterance",
    methodSignature: "Node 2 · Slot Profile & Contextual Bridge Synthesis",
    harnessPrimitive: "resolve_scout_slot_profile · _build_contextual_bridge",
    stateReadsWrites:
      "Mod-11 CPF / CEP / Voltage + Bandit Pool → messages[-1] (role='scout')",
    fill: "#ECFDF5",
    stroke: "#10B981",
    textColor: "#065F46",
    badgeText: "NODE 2",
    badgeBg: "#059669",
  },
  {
    id: "apply_human_jitter_and_send",
    stepNumber: 3,
    label: "apply_human_jitter_and_send",
    methodSignature: "Node 3 · Biomimetic Cadence & 2-Step Gate Unblock",
    harnessPrimitive: "HumanJitterEngine · detect_native_whatsapp_gate",
    stateReadsWrites:
      "reading/thinking/composing + WAHA Transport → RawTurnResponse",
    fill: "#FFFBEB",
    stroke: "#D97706",
    textColor: "#92400E",
    badgeText: "NODE 3",
    badgeBg: "#D97706",
  },
  {
    id: "reflect_and_evaluate_goal",
    stepNumber: 4,
    label: "reflect_and_evaluate_goal",
    methodSignature: "Node 4 · Deterministic Gate Classifier & Bandit Reward",
    harnessPrimitive: "classify_flower_reflection · compute_turn_bandit_reward",
    stateReadsWrites:
      "response_received → gate_state, bandit_reward R_t ∈ [-1, +1], goal_completed",
    fill: "#EFF6FF",
    stroke: "#2563EB",
    textColor: "#1E40AF",
    badgeText: "NODE 4",
    badgeBg: "#2563EB",
  },
  {
    id: "persist_turn_to_honeycomb",
    stepNumber: 5,
    label: "persist_turn_to_honeycomb",
    methodSignature: "Node 5 · SQLite WAL Ledger & HoneycombEnvelope ACK",
    harnessPrimitive: "ledger.record_turn · sync_garden_flower · verify_double_ack",
    stateReadsWrites:
      "TurnRecord + HoneycombEnvelope → turn_index + 1, episode_turns_remaining",
    fill: "#ECFDF5",
    stroke: "#007A53",
    textColor: "#005A3C",
    badgeText: "NODE 5",
    badgeBg: "#007A53",
  },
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
  // Available scouts to inspect in the selector bar (prioritize active Garden bees, then colony bees, then fallback)
  const availableScouts = useMemo<PixelBeeActor[]>(() => {
    if (bees.length > 0) return bees;
    if (colonyBees && colonyBees.length > 0) return colonyBees.slice(0, 5);
    return FALLBACK_SCOUTS;
  }, [bees, colonyBees]);

  // Currently inspected Scout bound to selectedBeeId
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

  // Bound flower stage for this specific Scout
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

  // Filter turns executed specifically by this Scout
  const scoutTurns = useMemo<TurnRecord[]>(() => {
    return recentTurns.filter((t) => matchesScoutTurn(t.scout_id, activeScout));
  }, [recentTurns, activeScout]);

  const latestScoutTurn = scoutTurns[0] ?? null;

  const slotProfile = useMemo(
    () => resolveDeterministicSlotProfile(activeScout.id, activeScout.name),
    [activeScout.id, activeScout.name]
  );

  // Deterministic harness state values for the selected Scout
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

  const rttMs =
    latestScoutTurn?.raw_rtt_ms ??
    boundFlower?.rttMs ??
    0;

  const blockerType =
    latestScoutTurn?.blocker_type && latestScoutTurn.blocker_type !== "NONE"
      ? latestScoutTurn.blocker_type
      : boundFlower?.blockerReason || "NONE";

  const promptSent =
    latestScoutTurn?.prompt_sent ||
    boundFlower?.promptSent ||
    "Aguardando execução de turno por esta Scout.";

  const responseReceived =
    latestScoutTurn?.response_received ||
    (boundFlower?.agentQuote
      ? stripQuotes(boundFlower.agentQuote)
      : boundFlower?.summary || "Aguardando resposta do canal alvo.");

  const renderStaticHarnessNode = (
    node: ScoutHarnessNodeSpec,
    x: number,
    y: number,
    width: number,
    height: number
  ) => {
    return (
      <g key={node.id} style={{ cursor: "default", pointerEvents: "none" }}>
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx={12}
          fill={node.fill}
          stroke={node.stroke}
          strokeWidth={1.7}
        />

        {/* Function name */}
        <text
          x={x + width / 2}
          y={y + 20}
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fill={node.textColor}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {node.label}
        </text>

        {/* Deterministic harness primitive pill inside node */}
        <rect
          x={x + 12}
          y={y + height - 20}
          width={width - 24}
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
          fontSize="8.8"
          fontWeight="700"
          fill="#334155"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {node.harnessPrimitive}
        </text>

        {/* Top-Right Step Badge */}
        <g transform={`translate(${x + width - 48}, ${y - 8})`}>
          <rect
            x={0}
            y={0}
            width={44}
            height={15}
            rx={7.5}
            fill={node.badgeBg}
          />
          <text
            x={22}
            y={10.5}
            textAnchor="middle"
            fontSize="8"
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
            StateGraph(ScoutSessionState) · 5 Nós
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
            Harness Determinístico Ativo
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
                title={`Visualizar grafo e harness determinístico de ${scout.name}`}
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

      {/* MAIN TWO-COLUMN LAYOUT: Left Static StateGraph SVG + Right Deterministic Harness Inspector */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(340px, 1.25fr) minmax(300px, 1fr)",
          gap: 14,
          alignItems: "start",
        }}
      >
        {/* LEFT: Purely Visual/Informative StateGraph(ScoutSessionState) SVG */}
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
            viewBox="0 0 600 540"
            style={{
              width: "100%",
              maxWidth: 600,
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
            </defs>

            {/* __start__ */}
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={230}
                y={8}
                width={140}
                height={28}
                rx={14}
                fill="#F8FAFC"
                stroke="#64748B"
                strokeWidth={1.5}
              />
              <text
                x={300}
                y={26}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="#334155"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                __start__
              </text>
            </g>

            {/* Edge: __start__ -> perceive_and_claim_goal */}
            <line
              x1={300}
              y1={36}
              x2={300}
              y2={58}
              stroke="#7C3AED"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-purple)"
            />

            {/* NODE 1: perceive_and_claim_goal */}
            {renderStaticHarnessNode(SCOUT_GRAPH_NODES[0], 145, 60, 310, 48)}

            {/* Edge: perceive_and_claim_goal -> prepare_next_utterance */}
            <line
              x1={300}
              y1={108}
              x2={300}
              y2={136}
              stroke="#10B981"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-green)"
            />

            {/* NODE 2: prepare_next_utterance */}
            {renderStaticHarnessNode(SCOUT_GRAPH_NODES[1], 145, 138, 310, 48)}

            {/* Edge: prepare_next_utterance -> apply_human_jitter_and_send */}
            <line
              x1={300}
              y1={186}
              x2={300}
              y2={220}
              stroke="#D97706"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-amber)"
            />

            {/* Dashed Harness Container around Node 3 (Biomimetic Jitter + 2-Step Native Gate Unblock) */}
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={118}
                y={204}
                width={364}
                height={80}
                rx={14}
                fill="rgba(254, 243, 199, 0.24)"
                stroke="#F59E0B"
                strokeWidth={1.3}
                strokeDasharray="6 4"
              />
              <text
                x={300}
                y={216}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill="#92400E"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                HARNESS BIOMIMÉTICO &amp; 2-STEP GATE AUTO-UNBLOCK
              </text>
            </g>

            {/* NODE 3: apply_human_jitter_and_send */}
            {renderStaticHarnessNode(SCOUT_GRAPH_NODES[2], 145, 224, 310, 48)}

            {/* Edge: apply_human_jitter_and_send -> reflect_and_evaluate_goal */}
            <line
              x1={300}
              y1={272}
              x2={300}
              y2={308}
              stroke="#2563EB"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-blue)"
            />

            {/* NODE 4: reflect_and_evaluate_goal */}
            {renderStaticHarnessNode(SCOUT_GRAPH_NODES[3], 145, 310, 310, 48)}

            {/* Edge: reflect_and_evaluate_goal -> persist_turn_to_honeycomb */}
            <line
              x1={300}
              y1={358}
              x2={300}
              y2={388}
              stroke="#007A53"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-green)"
            />

            {/* NODE 5: persist_turn_to_honeycomb */}
            {renderStaticHarnessNode(SCOUT_GRAPH_NODES[4], 145, 390, 310, 48)}

            {/* Conditional Edge Diamond / Pill: _should_continue_episode */}
            <line
              x1={300}
              y1={438}
              x2={300}
              y2={458}
              stroke="#64748B"
              strokeWidth={1.8}
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={195}
                y={458}
                width={210}
                height={22}
                rx={11}
                fill="#F1F5F9"
                stroke="#64748B"
                strokeWidth={1.2}
                strokeDasharray="4 2"
              />
              <text
                x={300}
                y={472.5}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fill="#334155"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                _should_continue_episode(state)
              </text>
            </g>

            {/* Loop Edge: "continue" -> perceive_and_claim_goal */}
            <path
              d="M 195 469 C 42 469, 42 84, 143 84"
              fill="none"
              stroke="#7C3AED"
              strokeWidth={1.8}
              strokeDasharray="5 3"
              markerEnd="url(#scout-lg-arrow-purple)"
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={18}
                y={254}
                width={92}
                height={30}
                rx={8}
                fill="#F3E8FF"
                stroke="#7C3AED"
                strokeWidth={1}
              />
              <text
                x={64}
                y={267}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill="#5B21B6"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                &quot;continue&quot; ↺
              </text>
              <text
                x={64}
                y={278}
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="600"
                fill="#6D28D9"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                turns_rem &gt; 0
              </text>
            </g>

            {/* Right Guard Bypass Edge: idempotency_discarded -> __end__ */}
            <path
              d="M 455 84 C 556 84, 556 516, 372 516"
              fill="none"
              stroke="#94A3B8"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              markerEnd="url(#scout-lg-arrow-slate)"
            />
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={488}
                y={254}
                width={98}
                height={30}
                rx={8}
                fill="#F8FAFC"
                stroke="#94A3B8"
                strokeWidth={1}
              />
              <text
                x={537}
                y={267}
                textAnchor="middle"
                fontSize="8"
                fontWeight="800"
                fill="#475569"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                idempotency
              </text>
              <text
                x={537}
                y={278}
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="600"
                fill="#64748B"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                discarded → end
              </text>
            </g>

            {/* Edge: _should_continue_episode ("end") -> __end__ */}
            <line
              x1={300}
              y1={480}
              x2={300}
              y2={500}
              stroke="#007A53"
              strokeWidth={2}
              markerEnd="url(#scout-lg-arrow-green)"
            />

            {/* __end__ */}
            <g style={{ cursor: "default", pointerEvents: "none" }}>
              <rect
                x={230}
                y={502}
                width={140}
                height={28}
                rx={14}
                fill="#F8FAFC"
                stroke="#64748B"
                strokeWidth={1.5}
              />
              <text
                x={300}
                y={520}
                textAnchor="middle"
                fontSize="11.5"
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
                  ScoutAgentRuntime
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
                  color: "#005A3C",
                  fontFamily: "var(--font-mono)",
                }}
              >
                Mod-11 Sintético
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
                <span style={{ color: "var(--ink3)" }}> Tensão/Faixa:</span>{" "}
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
                {rttMs > 0 ? `${rttMs}ms` : "Standby"} · {scoutTurns.length}{" "}
                {scoutTurns.length === 1 ? "turno" : "turnos"}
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
                Native Gate Unblocker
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
                {blockerType}
              </div>
            </div>
          </div>

          {/* 4. Deterministic 5-Node Harness Pipeline Specification */}
          <div
            style={{
              padding: "9px 11px",
              borderRadius: 9,
              background: "#FAF9F5",
              border: "1px solid rgba(25, 25, 24, 0.09)",
              display: "flex",
              flexDirection: "column",
              gap: 5,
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
              Pipeline Determinístico (ScoutSessionState)
            </div>
            {SCOUT_GRAPH_NODES.map((n) => (
              <div
                key={n.id}
                style={{
                  fontSize: 11,
                  lineHeight: 1.35,
                  display: "flex",
                  alignItems: "baseline",
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontWeight: 800,
                    fontSize: 10,
                    color: n.textColor,
                    flexShrink: 0,
                  }}
                >
                  {n.stepNumber}. {n.label}:
                </span>
                <span style={{ color: "var(--ink2)", fontSize: 10.5 }}>
                  {n.stateReadsWrites}
                </span>
              </div>
            ))}
          </div>

          {/* 5. Last Executed Turn by this Scout */}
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
              <span style={{ color: "var(--ink2)" }}>“{promptSent}”</span>
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>Resposta:</strong>{" "}
              <span style={{ color: "var(--ink2)" }}>“{responseReceived}”</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
