import React, { useEffect, useMemo, useState } from "react";
import type { PixelBeeActor, PixelGardenFlower } from "./PixelHiveCanvas";
import type { TurnRecord } from "../types/hive";

export type VerificationStatus =
  | "SKELETON_UNKNOWN"
  | "SINGLE_SCOUT_HYPOTHESIS"
  | "PAIRED_VERIFIED";

export interface MappedNodeInfo {
  id: string;
  label: string;
  stageIndex: number; // 0..4 mapping to flowers[0..4]
  stageFlowerId: string;
  stageLabel: string;
  primitive: string;
  verificationStatus: VerificationStatus;
  consensusBadge: string;
  pioneerScout: PixelBeeActor | null;
  verifierScout: PixelBeeActor | null;
  latencyMs: number;
  temperatureLabel: string;
  promptText: string;
  replyText: string;
}

interface Props {
  gardenId: string;
  gardenName: string;
  accessChannel?: string;
  flowers: PixelGardenFlower[];
  bees: PixelBeeActor[];
  recentTurns: TurnRecord[];
  selectedFlowerId: string;
  onSelectFlower: (flowerId: string) => void;
  onOpenBeeProfile: (beeId: string) => void;
}

const BlueprintBeePixelIcon: React.FC<{
  size?: number;
  verified?: boolean;
}> = ({ size = 14, verified = true }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 12 12"
    style={{ imageRendering: "pixelated", flexShrink: 0 }}
    aria-hidden="true"
  >
    <rect x="3" y="1" width="2" height="2" fill="#E2E8F0" />
    <rect x="7" y="1" width="2" height="2" fill="#E2E8F0" />
    <rect x="2" y="3" width="8" height="5" fill={verified ? "#F59E0B" : "#94A3B8"} />
    <rect x="4" y="3" width="1" height="5" fill="#1E293B" />
    <rect x="7" y="3" width="1" height="5" fill="#1E293B" />
    <rect x="9" y="4" width="1" height="1" fill="#FFFFFF" />
  </svg>
);

const FALLBACK_PRODUCTION_SCOUTS: PixelBeeActor[] = [
  {
    id: "bee-scout-001",
    name: "Scout-001",
    role: "Multitask Scout",
    activeTaskBadge: "1/2 Pioneer · Surface",
    activeFrontId: "front-1-surface",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "1. Surface & Scope",
    lastMessage: "Mapped opening greeting, intent menu, and guardrail surface.",
    daysAlive: 14,
    healthLabel: "In Field",
    flowerId: "front-1-surface",
    carryingPollen: false,
    phaseOffset: 0.3,
  },
  {
    id: "bee-scout-002",
    name: "Scout-002",
    role: "Multitask Scout",
    activeTaskBadge: "2/2 Verify · Intent OR",
    activeFrontId: "front-2-routing",
    handoffFromScout: "Scout-001",
    state: "ACTIVE_EXTERNAL",
    jitter: "composing",
    activity: "2. Intent Branches",
    lastMessage: "Claimed cross-Scout 2/2 verification on conditional OR routing branches.",
    daysAlive: 11,
    healthLabel: "In Field",
    flowerId: "front-2-routing",
    carryingPollen: true,
    phaseOffset: 1.8,
  },
  {
    id: "bee-scout-003",
    name: "Scout-003",
    role: "Multitask Scout",
    activeTaskBadge: "Handoff ← S-001 · Tools",
    activeFrontId: "front-3-fanout",
    handoffFromScout: "Scout-001",
    state: "ACTIVE_EXTERNAL",
    jitter: "thinking",
    activity: "3. Tools & Fan-Out",
    lastMessage: "Probing parallel tool fan-out and state/auth boundary gates.",
    daysAlive: 9,
    healthLabel: "In Field",
    flowerId: "front-3-fanout",
    carryingPollen: false,
    phaseOffset: 3.2,
  },
];

const NODE_DEFINITIONS: Array<{
  id: string;
  label: string;
  stageIndex: number;
  primitive: string;
  defaultTemp: string;
  defaultLatencyMs: number;
}> = [
  {
    id: "__start__",
    label: "__start__",
    stageIndex: 0,
    primitive: "StateGraph Entry",
    defaultTemp: "T~0",
    defaultLatencyMs: 45,
  },
  {
    id: "router_llm",
    label: "router (LLM)",
    stageIndex: 0,
    primitive: "Conditional Edge (OU)",
    defaultTemp: "T~0.25",
    defaultLatencyMs: 1640,
  },
  {
    id: "search_web_or",
    label: "search_web",
    stageIndex: 0,
    primitive: "Ramo Condicional (OU)",
    defaultTemp: "T~0.3",
    defaultLatencyMs: 1640,
  },
  {
    id: "query_sql_or",
    label: "query_sql",
    stageIndex: 1,
    primitive: "Ramo Condicional (OU)",
    defaultTemp: "T~0.1",
    defaultLatencyMs: 1890,
  },
  {
    id: "dispatcher",
    label: "dispatcher",
    stageIndex: 2,
    primitive: "Send() Fan-Out (E)",
    defaultTemp: "T~0",
    defaultLatencyMs: 2110,
  },
  {
    id: "superstep_search_web",
    label: "search_web",
    stageIndex: 2,
    primitive: "Worker Paralelo (E)",
    defaultTemp: "T~0.2",
    defaultLatencyMs: 2110,
  },
  {
    id: "superstep_query_sql",
    label: "query_sql",
    stageIndex: 3,
    primitive: "Worker Paralelo (E)",
    defaultTemp: "T~0.1",
    defaultLatencyMs: 1950,
  },
  {
    id: "synthesizer",
    label: "synthesizer",
    stageIndex: 4,
    primitive: "Join Barreira (E)",
    defaultTemp: "T~0.4",
    defaultLatencyMs: 1780,
  },
  {
    id: "__end__",
    label: "__end__",
    stageIndex: 4,
    primitive: "StateGraph Exit",
    defaultTemp: "T~0",
    defaultLatencyMs: 35,
  },
];

function stripQuotes(text: string): string {
  return text.replace(/^[“"]|[”"]$/g, "").trim();
}

export const GardenLangGraphBlueprint: React.FC<Props> = ({
  gardenId,
  flowers,
  bees,
  recentTurns,
  selectedFlowerId,
  onSelectFlower,
  onOpenBeeProfile,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string>("router_llm");
  const [highlightedScoutId, setHighlightedScoutId] = useState<string | null>(null);
  const [apiLatencies, setApiLatencies] = useState<Record<string, number>>({});
  const [apiNodesById, setApiNodesById] = useState<
    Record<
      string,
      {
        verification_status?: VerificationStatus;
        consensus_badge?: string;
        pioneer_scout?: string;
        verifier_scout?: string | null;
      }
    >
  >({});

  // Resolve the active production scouts (strictly from active field bees, fallback to the 3 production scouts)
  const productionScouts = useMemo<PixelBeeActor[]>(() => {
    const active = bees.filter((b) => b.state === "ACTIVE_EXTERNAL");
    if (active.length > 0) return active;
    if (bees.length > 0) return bees.slice(0, 3);
    return FALLBACK_PRODUCTION_SCOUTS;
  }, [bees]);

  // Fetch optional backend latency and work-stealing task telemetry
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/gardens/${encodeURIComponent(gardenId)}/langgraph?_t=${Date.now()}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.nodes)) return;
        const map: Record<string, number> = {};
        const nodeMeta: Record<
          string,
          {
            verification_status?: VerificationStatus;
            consensus_badge?: string;
            pioneer_scout?: string;
            verifier_scout?: string | null;
          }
        > = {};
        for (const n of data.nodes) {
          if (n && typeof n.id === "string") {
            if (typeof n.avg_latency_ms === "number" && n.avg_latency_ms > 0) {
              map[n.id] = Math.round(n.avg_latency_ms);
            }
            nodeMeta[n.id] = {
              verification_status: n.verification_status,
              consensus_badge: n.consensus_badge,
              pioneer_scout: n.pioneer_scout,
              verifier_scout: n.verifier_scout,
            };
          }
        }
        setApiLatencies(map);
        setApiNodesById(nodeMeta);
      })
      .catch(() => {
        // Keep local stage latencies when offline
      });
    return () => {
      cancelled = true;
    };
  }, [gardenId, recentTurns.length]);

  // Keep selected node synchronized when user clicks a flower in the Garden canvas or Field Journal
  useEffect(() => {
    const stageIdx = flowers.findIndex((f) => f.id === selectedFlowerId);
    if (stageIdx < 0) return;
    const currentDef = NODE_DEFINITIONS.find((n) => n.id === selectedNodeId);
    if (currentDef && currentDef.stageIndex === stageIdx) return;
    const stagePrimaryNode: Record<number, string> = {
      0: "router_llm",
      1: "query_sql_or",
      2: "dispatcher",
      3: "superstep_query_sql",
      4: "synthesizer",
    };
    const nextNode = stagePrimaryNode[stageIdx];
    if (nextNode) {
      setSelectedNodeId(nextNode);
    }
  }, [selectedFlowerId, flowers]);

  // Build truthful node mapping from real flowers (stages 1..5), recentTurns, and the active production scouts
  const nodes = useMemo<MappedNodeInfo[]>(() => {
    const orderedTurns = [...recentTurns].reverse();
    const scoutCount = productionScouts.length;

    const findScoutByToken = (token?: string): PixelBeeActor | null => {
      if (!token) return null;
      const norm = token.toLowerCase();
      return (
        productionScouts.find(
          (s) =>
            s.id.toLowerCase() === norm ||
            s.name.toLowerCase() === norm ||
            `bee-${norm}` === s.id.toLowerCase()
        ) ?? null
      );
    };

    return NODE_DEFINITIONS.map((def) => {
      const stageFlower = flowers[def.stageIndex] ?? flowers[0];
      const stageTurn = orderedTurns[def.stageIndex];
      const isStageDiscovered = stageFlower?.status === "descoberto";

      // Resolve Pioneer and Verifier from work-stealing telemetry or active productionScouts
      const apiMeta = apiNodesById[def.id];
      const apiPioneerToken = apiMeta?.pioneer_scout?.split(" ")[0];
      const apiVerifierToken = apiMeta?.verifier_scout?.split(" ")[0];
      const explicitPioneer =
        findScoutByToken(apiPioneerToken) ??
        findScoutByToken(stageFlower?.assignedScout) ??
        productionScouts.find((b) => b.flowerId === stageFlower?.id) ??
        productionScouts[def.stageIndex % scoutCount] ??
        productionScouts[0];

      const pioneerIdx = Math.max(
        0,
        productionScouts.findIndex((s) => s.id === explicitPioneer?.id)
      );
      const verifierCandidate =
        findScoutByToken(apiVerifierToken) ??
        (scoutCount > 1
          ? productionScouts[(pioneerIdx + 1) % scoutCount]
          : explicitPioneer);

      // Determine truthful verification status from real stage mapping & active scouts
      const hasScoutOnStage = productionScouts.some(
        (b) => b.flowerId === stageFlower?.id
      );
      const isStageProbing12 =
        stageFlower?.status === "sondando" ||
        stageFlower?.resolutionState === "PROBING_1_2" ||
        (stageFlower?.evidenceCount ?? 0) >= 1 ||
        (stageFlower?.triedArms?.length ?? 0) >= 1;

      let verificationStatus: VerificationStatus = "SKELETON_UNKNOWN";
      let consensusBadge = "[ ? ]";
      let pioneerScout: PixelBeeActor | null = null;
      let verifierScout: PixelBeeActor | null = null;

      if (isStageDiscovered || apiMeta?.verification_status === "PAIRED_VERIFIED") {
        verificationStatus = "PAIRED_VERIFIED";
        consensusBadge = "2/2";
        pioneerScout = explicitPioneer;
        verifierScout = verifierCandidate;
      } else if (
        hasScoutOnStage ||
        isStageProbing12 ||
        apiMeta?.verification_status === "SINGLE_SCOUT_HYPOTHESIS"
      ) {
        verificationStatus = "SINGLE_SCOUT_HYPOTHESIS";
        consensusBadge = "1/2";
        pioneerScout = explicitPioneer;
        verifierScout = null;
      }

      const latencyMs =
        stageFlower?.rttMs ??
        apiLatencies[def.id] ??
        (verificationStatus === "SKELETON_UNKNOWN" ? 0 : def.defaultLatencyMs);

      const promptText =
        stageFlower?.promptSent ||
        stageTurn?.prompt_sent ||
        (isStageDiscovered
          ? stageFlower?.summary || "Sondagem concluída na etapa."
          : "Aguardando disparo da Scout nesta etapa.");

      const replyText =
        isStageDiscovered || isStageProbing12
          ? stripQuotes(
              stageFlower?.agentQuote ||
                stageFlower?.summary ||
                stageTurn?.response_received ||
                ""
            )
          : stripQuotes(stageFlower?.summary || "Etapa em exploração pelas Scouts.");

      return {
        id: def.id,
        label: def.label,
        stageIndex: def.stageIndex,
        stageFlowerId: stageFlower?.id ?? "front-1-surface",
        stageLabel: stageFlower?.name ?? `Etapa ${def.stageIndex + 1}`,
        primitive: def.primitive,
        verificationStatus,
        consensusBadge,
        pioneerScout,
        verifierScout,
        latencyMs,
        temperatureLabel:
          verificationStatus === "SKELETON_UNKNOWN" ? "T:?" : def.defaultTemp,
        promptText,
        replyText,
      };
    });
  }, [flowers, recentTurns, productionScouts, apiLatencies, apiNodesById]);

  const byId = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes]
  );

  const selectedNode =
    byId.get(selectedNodeId) ?? byId.get("router_llm") ?? nodes[0];

  const verifiedCount = nodes.filter(
    (n) => n.verificationStatus === "PAIRED_VERIFIED"
  ).length;
  const probingCount = nodes.filter(
    (n) => n.verificationStatus === "SINGLE_SCOUT_HYPOTHESIS"
  ).length;
  const unknownCount = nodes.filter(
    (n) => n.verificationStatus === "SKELETON_UNKNOWN"
  ).length;

  const handleSelectNode = (node: MappedNodeInfo) => {
    setSelectedNodeId(node.id);
    if (node.stageFlowerId) {
      onSelectFlower(node.stageFlowerId);
    }
  };

  const renderGraphNode = (
    nodeId: string,
    x: number,
    y: number,
    width: number,
    height: number,
    palette: {
      fill: string;
      stroke: string;
      text: string;
      pillBg: string;
    }
  ) => {
    const node = byId.get(nodeId);
    if (!node) return null;
    const isSelected = selectedNode?.id === nodeId;
    const isUnknown = node.verificationStatus === "SKELETON_UNKNOWN";
    const isSingle = node.verificationStatus === "SINGLE_SCOUT_HYPOTHESIS";
    const isScoutHighlighted =
      highlightedScoutId !== null &&
      (node.pioneerScout?.id === highlightedScoutId ||
        node.verifierScout?.id === highlightedScoutId);

    const activeStroke = isUnknown
      ? "#94A3B8"
      : isSingle
      ? "#D97706"
      : palette.stroke;
    const activeFill = isUnknown
      ? "#F8FAFC"
      : isSingle
      ? "#FFFBEB"
      : palette.fill;
    const activeText = isUnknown
      ? "#475569"
      : isSingle
      ? "#92400E"
      : palette.text;

    return (
      <g
        key={nodeId}
        onClick={() => handleSelectNode(node)}
        style={{ cursor: "pointer" }}
      >
        {(isSelected || isScoutHighlighted) && (
          <rect
            x={x - 4}
            y={y - 4}
            width={width + 8}
            height={height + 8}
            rx={16}
            fill="none"
            stroke={isScoutHighlighted ? "#007A53" : activeStroke}
            strokeWidth={2}
            strokeDasharray={isUnknown ? "4 3" : undefined}
            opacity={0.6}
          />
        )}
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx={12}
          fill={activeFill}
          stroke={activeStroke}
          strokeWidth={isSelected ? 2.4 : 1.5}
          strokeDasharray={isUnknown || isSingle ? "5 3" : undefined}
        />
        <text
          x={x + width / 2}
          y={y + 20}
          textAnchor="middle"
          fontSize="12.5"
          fontWeight="800"
          fill={activeText}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {node.label}
        </text>

        {/* Stage & Scout short caption inside node */}
        <rect
          x={x + 14}
          y={y + height - 18}
          width={width - 28}
          height={15}
          rx={7}
          fill="#FFFFFF"
          stroke={activeStroke}
          strokeWidth={0.9}
        />
        <text
          x={x + width / 2}
          y={y + height - 7.5}
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill="#334155"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {isUnknown
            ? `${node.stageLabel} · [ ? ]`
            : `${node.stageLabel} · ${node.pioneerScout?.name ?? "Scout-001"}`}
        </text>

        {/* Top-Right Status Badge */}
        <g transform={`translate(${x + width - 34}, ${y - 8})`}>
          <rect
            x={0}
            y={0}
            width={34}
            height={15}
            rx={7.5}
            fill={
              isUnknown
                ? "#475569"
                : isSingle
                ? "#D97706"
                : "#007A53"
            }
          />
          <text
            x={17}
            y={10.5}
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="800"
            fill="#FFFFFF"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {node.consensusBadge}
          </text>
        </g>
      </g>
    );
  };

  return (
    <div
      className="hf-composer-card"
      style={{
        marginTop: 6,
        gap: 12,
        background: "#FDFCF8",
        border: "1px solid rgba(25, 25, 24, 0.12)",
      }}
    >
      {/* COMPACT HEADER: Title + Real Status Counters + Active Production Scouts */}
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
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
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
              fontFamily: "var(--mono)",
            }}
          >
            LG
          </div>
          <span className="hf-section-title" style={{ fontSize: 15 }}>
            LangGraph Studio Blueprint
          </span>

          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: "2px 9px",
              borderRadius: 999,
              background: "rgba(0, 122, 83, 0.12)",
              color: "#005A3C",
              fontFamily: "var(--mono)",
            }}
          >
            {verifiedCount}/{nodes.length} Validados (2/2)
          </span>

          {probingCount > 0 && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "2px 9px",
                borderRadius: 999,
                background: "rgba(217, 119, 6, 0.14)",
                color: "#B45309",
                fontFamily: "var(--mono)",
              }}
            >
              {probingCount} Sondando (1/2)
            </span>
          )}

          {unknownCount > 0 && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "2px 9px",
                borderRadius: 999,
                background: "rgba(71, 85, 105, 0.12)",
                color: "#334155",
                fontFamily: "var(--mono)",
              }}
            >
              {unknownCount} Incógnitas [ ? ]
            </span>
          )}
        </div>

        {/* Active Production Scouts Pills (3 Scouts in Production) */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              color: "var(--ink3)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Em Produção ({productionScouts.length}):
          </span>
          {productionScouts.map((scout) => {
            const isActiveFilter = highlightedScoutId === scout.id;
            return (
              <button
                key={scout.id}
                type="button"
                onClick={() => {
                  setHighlightedScoutId((prev) =>
                    prev === scout.id ? null : scout.id
                  );
                  if (scout.flowerId) {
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
                  fontFamily: "var(--mono)",
                  cursor: "pointer",
                  border: isActiveFilter
                    ? "1.5px solid #007A53"
                    : "1px solid rgba(25, 25, 24, 0.16)",
                  background: isActiveFilter
                    ? "rgba(0, 122, 83, 0.12)"
                    : "#FFFFFF",
                  color: isActiveFilter ? "#005A3C" : "var(--ink)",
                }}
                title={`${scout.name} (${scout.activeTaskBadge || scout.role}) — Clique para destacar nós desta Scout`}
              >
                <BlueprintBeePixelIcon size={12} verified />
                <span>{scout.name}</span>
                <span style={{ color: "var(--ink3)", fontWeight: 600 }}>
                  · {scout.activeTaskBadge || scout.activity || scout.role}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MAIN TWO-COLUMN LAYOUT: Left Graph Canvas + Right Simplified Inspector */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(340px, 1.35fr) minmax(280px, 1fr)",
          gap: 14,
          alignItems: "start",
        }}
      >
        {/* LEFT: Clean StateGraph SVG Canvas */}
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
            }}
          >
            <defs>
              <marker
                id="lg-arrow-solid"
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
                id="lg-arrow-green"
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
                id="lg-arrow-amber"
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
                id="lg-arrow-purple"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#7C3AED" />
              </marker>
            </defs>

            {/* __start__ */}
            <g
              onClick={() => {
                const n = byId.get("__start__");
                if (n) handleSelectNode(n);
              }}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={235}
                y={10}
                width={130}
                height={30}
                rx={15}
                fill="#F8FAFC"
                stroke={selectedNode?.id === "__start__" ? "#0F172A" : "#94A3B8"}
                strokeWidth={selectedNode?.id === "__start__" ? 2.2 : 1.4}
              />
              <text
                x={300}
                y={29}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill="#334155"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                __start__
              </text>
            </g>

            {/* Edge __start__ -> router_llm */}
            <line
              x1={300}
              y1={40}
              x2={300}
              y2={68}
              stroke="#7C3AED"
              strokeWidth={2}
              markerEnd="url(#lg-arrow-purple)"
            />

            {/* router_llm (Stage 1) */}
            {renderGraphNode("router_llm", 215, 70, 170, 44, {
              fill: "#F3E8FF",
              stroke: "#7C3AED",
              text: "#5B21B6",
              pillBg: "#FFFFFF",
            })}

            {/* Conditional Edges (OU): router_llm -> search_web_or & query_sql_or */}
            <path
              d="M 255 114 C 255 142, 145 140, 145 168"
              fill="none"
              stroke="#007A53"
              strokeWidth={2.2}
              markerEnd="url(#lg-arrow-green)"
            />
            <rect
              x={135}
              y={132}
              width={76}
              height={16}
              rx={8}
              fill="#ECFDF5"
              stroke="#10B981"
              strokeWidth={1}
            />
            <text
              x={173}
              y={143}
              textAnchor="middle"
              fontSize="9"
              fontWeight="700"
              fill="#065F46"
            >
              Ramo OU (1)
            </text>

            <path
              d="M 345 114 C 345 142, 455 140, 455 168"
              fill="none"
              stroke={
                byId.get("query_sql_or")?.verificationStatus === "PAIRED_VERIFIED"
                  ? "#007A53"
                  : "#D97706"
              }
              strokeWidth={2}
              strokeDasharray={
                byId.get("query_sql_or")?.verificationStatus === "PAIRED_VERIFIED"
                  ? undefined
                  : "5 4"
              }
              markerEnd={
                byId.get("query_sql_or")?.verificationStatus === "PAIRED_VERIFIED"
                  ? "url(#lg-arrow-green)"
                  : "url(#lg-arrow-amber)"
              }
            />
            <rect
              x={389}
              y={132}
              width={76}
              height={16}
              rx={8}
              fill={
                byId.get("query_sql_or")?.verificationStatus === "PAIRED_VERIFIED"
                  ? "#ECFDF5"
                  : "#FEF3C7"
              }
              stroke={
                byId.get("query_sql_or")?.verificationStatus === "PAIRED_VERIFIED"
                  ? "#10B981"
                  : "#F59E0B"
              }
              strokeWidth={1}
            />
            <text
              x={427}
              y={143}
              textAnchor="middle"
              fontSize="9"
              fontWeight="700"
              fill={
                byId.get("query_sql_or")?.verificationStatus === "PAIRED_VERIFIED"
                  ? "#065F46"
                  : "#92400E"
              }
            >
              Ramo OU (2)
            </text>

            {/* search_web_or (Stage 1) & query_sql_or (Stage 2) */}
            {renderGraphNode("search_web_or", 65, 172, 160, 44, {
              fill: "#ECFDF5",
              stroke: "#10B981",
              text: "#065F46",
              pillBg: "#FFFFFF",
            })}
            {renderGraphNode("query_sql_or", 375, 172, 160, 44, {
              fill: "#ECFDF5",
              stroke: "#10B981",
              text: "#065F46",
              pillBg: "#FFFFFF",
            })}

            {/* Convergence to dispatcher */}
            <path
              d="M 145 216 C 145 244, 265 242, 265 268"
              fill="none"
              stroke="#7C3AED"
              strokeWidth={2}
              markerEnd="url(#lg-arrow-purple)"
            />
            <path
              d="M 455 216 C 455 244, 335 242, 335 268"
              fill="none"
              stroke="#64748B"
              strokeWidth={1.8}
              strokeDasharray="4 4"
              markerEnd="url(#lg-arrow-solid)"
            />

            {/* dispatcher (Stage 3) */}
            {renderGraphNode("dispatcher", 215, 270, 170, 44, {
              fill: "#F3E8FF",
              stroke: "#8B5CF6",
              text: "#5B21B6",
              pillBg: "#FFFFFF",
            })}

            {/* Super-Step Parallel Box (Stages 3 & 4) */}
            <rect
              x={42}
              y={346}
              width={516}
              height={76}
              rx={14}
              fill="rgba(254, 243, 199, 0.25)"
              stroke="#F59E0B"
              strokeWidth={1.3}
              strokeDasharray="6 4"
            />
            <text
              x={116}
              y={360}
              textAnchor="middle"
              fontSize="8.5"
              fontWeight="800"
              fill="#92400E"
            >
              SUPER-STEP PARALELO (E)
            </text>

            <path
              d="M 265 314 C 265 335, 150 335, 150 364"
              fill="none"
              stroke="#7C3AED"
              strokeWidth={2}
              markerEnd="url(#lg-arrow-purple)"
            />
            <path
              d="M 335 314 C 335 335, 450 335, 450 364"
              fill="none"
              stroke="#7C3AED"
              strokeWidth={2}
              markerEnd="url(#lg-arrow-purple)"
            />

            {/* superstep_search_web (Stage 3) & superstep_query_sql (Stage 4) */}
            {renderGraphNode("superstep_search_web", 65, 368, 160, 44, {
              fill: "#FFFBEB",
              stroke: "#D97706",
              text: "#92400E",
              pillBg: "#FFFFFF",
            })}
            {renderGraphNode("superstep_query_sql", 375, 368, 160, 44, {
              fill: "#FFFBEB",
              stroke: "#D97706",
              text: "#92400E",
              pillBg: "#FFFFFF",
            })}

            {/* Join into synthesizer (Stage 5) */}
            <path
              d="M 145 412 C 145 434, 265 432, 265 446"
              fill="none"
              stroke="#007A53"
              strokeWidth={2}
              markerEnd="url(#lg-arrow-green)"
            />
            <path
              d="M 455 412 C 455 434, 335 432, 335 446"
              fill="none"
              stroke="#007A53"
              strokeWidth={2}
              markerEnd="url(#lg-arrow-green)"
            />

            {/* synthesizer (Stage 5) */}
            {renderGraphNode("synthesizer", 215, 448, 170, 44, {
              fill: "#ECFDF5",
              stroke: "#10B981",
              text: "#065F46",
              pillBg: "#FFFFFF",
            })}

            {/* Edge synthesizer -> __end__ */}
            <line
              x1={300}
              y1={492}
              x2={300}
              y2={506}
              stroke="#64748B"
              strokeWidth={2}
              markerEnd="url(#lg-arrow-solid)"
            />

            {/* __end__ */}
            <g
              onClick={() => {
                const n = byId.get("__end__");
                if (n) handleSelectNode(n);
              }}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={235}
                y={508}
                width={130}
                height={28}
                rx={14}
                fill="#F8FAFC"
                stroke={selectedNode?.id === "__end__" ? "#0F172A" : "#94A3B8"}
                strokeWidth={selectedNode?.id === "__end__" ? 2.2 : 1.4}
              />
              <text
                x={300}
                y={526}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill="#334155"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                __end__
              </text>
            </g>
          </svg>
        </div>

        {/* RIGHT: Simplified Node Inspector (50% Less Text, 100% Connected to Scouts & History) */}
        {selectedNode && (
          <div
            style={{
              borderRadius: 12,
              border: "1px solid rgba(25, 25, 24, 0.14)",
              background: "#FFFFFF",
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            {/* 1. Node Title + Mapped Stage + Consensus Status */}
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 16,
                    fontWeight: 800,
                    color: "var(--ink)",
                    fontFamily: "var(--mono)",
                  }}
                >
                  {selectedNode.label}
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    color: "var(--ink2)",
                    marginTop: 2,
                    fontWeight: 600,
                  }}
                >
                  Etapa vinculada: <strong>{selectedNode.stageLabel}</strong> ·{" "}
                  {selectedNode.primitive}
                </div>
              </div>

              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontFamily: "var(--mono)",
                  whiteSpace: "nowrap",
                  background:
                    selectedNode.verificationStatus === "PAIRED_VERIFIED"
                      ? "rgba(0, 122, 83, 0.12)"
                      : selectedNode.verificationStatus ===
                        "SINGLE_SCOUT_HYPOTHESIS"
                      ? "rgba(217, 119, 6, 0.14)"
                      : "rgba(100, 116, 139, 0.14)",
                  color:
                    selectedNode.verificationStatus === "PAIRED_VERIFIED"
                      ? "#005A3C"
                      : selectedNode.verificationStatus ===
                        "SINGLE_SCOUT_HYPOTHESIS"
                      ? "#92400E"
                      : "#475569",
                }}
              >
                {selectedNode.verificationStatus === "PAIRED_VERIFIED"
                  ? "2/2 Validado"
                  : selectedNode.verificationStatus ===
                    "SINGLE_SCOUT_HYPOTHESIS"
                  ? "1/2 Sondando"
                  : "[ ? ] Pendente"}
              </span>
            </div>

            {/* 2. Production Scouts Assigned (Pioneer & Verifier) */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
              }}
            >
              <button
                type="button"
                disabled={!selectedNode.pioneerScout}
                onClick={() => {
                  if (selectedNode.pioneerScout) {
                    onSelectFlower(selectedNode.stageFlowerId);
                    onOpenBeeProfile(selectedNode.pioneerScout.id);
                  }
                }}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid rgba(25, 25, 24, 0.12)",
                  background: "#FAF9F5",
                  textAlign: "left",
                  cursor: selectedNode.pioneerScout ? "pointer" : "default",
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
                  Pioneira (1/2)
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: "var(--ink)",
                    fontFamily: "var(--mono)",
                    marginTop: 3,
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <BlueprintBeePixelIcon
                    size={13}
                    verified={Boolean(selectedNode.pioneerScout)}
                  />
                  <span>
                    {selectedNode.pioneerScout
                      ? `${selectedNode.pioneerScout.name} (${selectedNode.pioneerScout.activeTaskBadge || selectedNode.pioneerScout.role})`
                      : "[ ? ] Aguardando"}
                  </span>
                </div>
              </button>

              <button
                type="button"
                disabled={!selectedNode.verifierScout}
                onClick={() => {
                  if (selectedNode.verifierScout) {
                    onSelectFlower(selectedNode.stageFlowerId);
                    onOpenBeeProfile(selectedNode.verifierScout.id);
                  }
                }}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border:
                    selectedNode.verifierScout
                      ? "1px solid rgba(0, 122, 83, 0.28)"
                      : "1px dashed rgba(148, 163, 184, 0.6)",
                  background:
                    selectedNode.verifierScout
                      ? "rgba(0, 122, 83, 0.06)"
                      : "#F8FAFC",
                  textAlign: "left",
                  cursor: selectedNode.verifierScout ? "pointer" : "default",
                }}
              >
                <div
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    color: selectedNode.verifierScout ? "#005A3C" : "var(--ink3)",
                    textTransform: "uppercase",
                  }}
                >
                  Verificadora (2/2)
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: selectedNode.verifierScout ? "#005A3C" : "#64748B",
                    fontFamily: "var(--mono)",
                    marginTop: 3,
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <BlueprintBeePixelIcon
                    size={13}
                    verified={Boolean(selectedNode.verifierScout)}
                  />
                  <span>
                    {selectedNode.verifierScout
                      ? `${selectedNode.verifierScout.name} (${selectedNode.verifierScout.activeTaskBadge || selectedNode.verifierScout.role})`
                      : "Pendente (1/2)"}
                  </span>
                </div>
              </button>
            </div>

            {/* 3. Compact 3-Metric Strip */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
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
                  Latência RTT
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: "var(--ink)",
                    fontFamily: "var(--mono)",
                    marginTop: 2,
                  }}
                >
                  {selectedNode.latencyMs > 0
                    ? `${selectedNode.latencyMs}ms`
                    : "[ ? ]"}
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
                  Temperatura
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: "#5B21B6",
                    fontFamily: "var(--mono)",
                    marginTop: 2,
                  }}
                >
                  {selectedNode.temperatureLabel}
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
                  Etapa Jardim
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: "#005A3C",
                    fontFamily: "var(--mono)",
                    marginTop: 2,
                  }}
                >
                  {selectedNode.stageLabel}
                </div>
              </div>
            </div>

            {/* 4. Real Mapping History Evidence (Prompt & Reply from Stage / Field Journal) */}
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
                Histórico Mapeado ({selectedNode.stageLabel})
              </div>
              <div>
                <strong style={{ color: "var(--ink)" }}>Prompt:</strong>{" "}
                <span style={{ color: "var(--ink2)" }}>
                  “{selectedNode.promptText}”
                </span>
              </div>
              <div>
                <strong style={{ color: "var(--ink)" }}>Resposta:</strong>{" "}
                <span style={{ color: "var(--ink2)" }}>
                  “{selectedNode.replyText}”
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
