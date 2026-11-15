import React, { useEffect, useState } from "react";
import { useHiveSocket } from "../hooks/useHiveSocket";
import {
  BotanicalFlowerGlyph,
  HyperFramesMark,
  ScoutBeeGlyph,
} from "./FrameyCursor";
import {
  GardenInteractivePixelCanvas,
  type HumanJitterPhase,
  type PixelBeeActor,
  type PixelGardenFlower,
} from "./PixelHiveCanvas";
import { ScoutProfileModal } from "./ScoutProfileModal";
import { ScoutLangGraphBlueprint } from "./ScoutLangGraphBlueprint";
import { HiveSettingsView } from "./HiveSettingsView";
import { McpLabView } from "./McpLabView";
import { PreflightCheckModal } from "./PreflightCheckModal";
import { WhatsNewModal } from "./WhatsNewModal";
import { DrawWithAgentModal, type DrawingAttachment } from "./DrawWithAgentModal";
import { SidebarUpdatesButton } from "./SidebarUpdatesButton";
import { handleLangfuseLinkClick } from "../utils/preflight";
import {
  type ActiveRoute,
  type FooterModalId,
  type HiveSubTabId,
  type McpLabTabId,
  type SettingsTabId,
  getPreservedSearch,
  getRouteTitle,
  parseRouteFromLocation,
  routeToPath,
} from "../utils/routing";

export type { ActiveRoute, FooterModalId, HiveSubTabId, McpLabTabId, SettingsTabId };

const STAGE_ALIAS_MAP: Record<string, string> = {
  "product-discovery": "front-1-surface",
  "bag-review": "front-2-routing",
  "bag-coupon": "front-2-routing",
  "delivery-payment": "front-3-fanout",
  "delivery-pickup": "front-3-fanout",
  "identification": "front-4-state-auth",
  "account-verification": "front-4-state-auth",
  "order-confirmation": "front-5-stress",
  "stage-1": "front-1-surface",
  "stage-2": "front-2-routing",
  "stage-3": "front-3-fanout",
  "stage-4": "front-4-state-auth",
  "stage-5": "front-5-stress",
};

const SCOUT_DISPLAY_ALIASES: Record<string, string> = {
  "Scout-001": "Scout-001",
  "Scout-002": "Scout-002",
  "Scout-003": "Scout-003",
  "Scout-004": "Scout-004",
  "Scout-005": "Scout-005",
  "Scout-006": "Scout-006",
  "Scout-007": "Scout-007",
  "Scout-008": "Scout-008",
  maya: "Scout-001",
  bia: "Scout-002",
  luna: "Scout-003",
  nina: "Scout-004",
  flora: "Scout-005",
  iris: "Scout-006",
  aurora: "Scout-007",
  clara: "Scout-008",
};

function formatScoutCode(rawName?: string | null): string {
  const trimmed = String(rawName ?? "").trim();
  if (!trimmed) return "Scout-001";
  if (SCOUT_DISPLAY_ALIASES[trimmed]) {
    return SCOUT_DISPLAY_ALIASES[trimmed];
  }
  const codeMatch = trimmed.match(/Scout-\d{3}/i);
  if (codeMatch) {
    return `Scout-${codeMatch[0].slice(-3)}`;
  }
  const lower = trimmed.toLowerCase();
  if (SCOUT_DISPLAY_ALIASES[lower]) {
    return SCOUT_DISPLAY_ALIASES[lower];
  }
  return trimmed;
}

const FOOTER_MODAL_CONTENT: Record<
  FooterModalId,
  {
    title: string;
    subtitle: string;
    sections: Array<{ heading: string; body: string }>;
  }
> = {
  terms: {
    title: "Terms of Use",
    subtitle: "Operational Governance & Authorized Evaluation Scope",
    sections: [
      {
        heading: "1. Authorized Surface Evaluation",
        body: "Scouts and conversational gardens may only target conversational endpoints, sandboxes, or WhatsApp channels owned or explicitly authorized by the operator.",
      },
      {
        heading: "2. Rate Limiting & Biomimetic Jitter",
        body: "Operators must preserve human-paced jitter, thermal cooldown thresholds, and per-mission turn limits configured in the Queen's Chamber to avoid disrupting target conversational services.",
      },
      {
        heading: "3. Local Execution Responsibility",
        body: "This workspace executes locally on the operator host. The operator assumes full responsibility for all LLM API keys, WAHA bridge sessions, and target credentials configured in the environment.",
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    subtitle: "Data Minimization, Local Storage & LGPD Boundaries",
    sections: [
      {
        heading: "1. Local-First Telemetry & Ledger",
        body: "Mission transcripts, Honeycomb Ledger SQLite checkpoints, and garden configurations are persisted locally on the operator host and are not transmitted to external telemetry collectors.",
      },
      {
        heading: "2. Credential & PII Masking",
        body: "Configured API keys are masked in server responses. Stage 3 account and CPF verification probes enforce synthetic test fixtures and automatic PII redaction prior to ledger storage.",
      },
      {
        heading: "3. Third-Party Model & Bridge Providers",
        body: "Conversational prompts and responses traverse only the AI model endpoints (e.g., Gemini API) and WhatsApp bridge sessions (WAHA) explicitly configured by the operator under Settings.",
      },
    ],
  },
  documentation: {
    title: "Documentation",
    subtitle: "Architecture Reference, Navigation Routes & CLI Quickstart",
    sections: [
      {
        heading: "1. Spatial Workspace & URL Taxonomy",
        body: "Navigate directly via clean History API paths: /hive/queen (Queen's Chamber), /hive/swarm (Swarm Overview), /hive/incubator (Scout Incubator), /gardens/<id> (Garden Blueprint & Live Transcript), /settings/<tab> (System Configuration), and /preview/spatial (Spatial Canvas Preview).",
      },
      {
        heading: "2. Queen, Scouts & Gardens Lifecycle",
        body: "Scouts mature through Incubator checklists before entering the Standby Pool. When dispatched by the Queen to a Garden, scouts execute the 5-stage conversational surface probe pipeline and record verified turns in the Honeycomb Ledger.",
      },
      {
        heading: "3. Model A & Development Runtime",
        body: "During frontend development, run Vite on :5173 proxying /api and /ws to FastAPI on :8090. For single-port Model A serving on :8090, run 'npm --prefix frontend run build' so FastAPI serves frontend/dist directly.",
      },
    ],
  },
};

export interface GardenInstance {
  id: string;
  name: string;
  accessChannel: string;
  mission: string;
  beeCount: 1 | 3 | 5 | 8;
  flowers: PixelGardenFlower[];
  missionProgress?: {
    completion_pct: number;
    validated_stages: number;
    probing_1_2_stages: number;
    unmapped_stages: number;
    total_stages: number;
    is_mission_complete: boolean;
    missing_summary_pt: string;
    stage_diagnostics?: Array<{
      id: string;
      name: string;
      status: string;
      resolution_state: string;
      retry_count: number;
      blocker_reason: string;
      missing_requirement: string;
    }>;
  };
}

export interface IncubatorChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

/**
 * The 5 Flowers in the Sandbox Garden (Conversational WhatsApp journey)
 * All titles simplified to max 2 words
 */
const SANDBOX_FLOWERS: PixelGardenFlower[] = [
  {
    id: "front-1-surface",
    stepNumber: 1,
    name: "1. Surface Scope",
    shortLabel: "1. Surface Scope",
    subtitle: "Entry & Guardrails",
    variant: "search",
    x: 38,
    y: 27,
    status: "explorando",
    summary: "Black-box entry probe: maps declared capabilities, domain boundaries, and opening guardrails.",
    agentQuote:
      "“Mapping the opening router __start__ -> router_llm to extract the target agent's capability surface without triggering block thresholds.”",
  },
  {
    id: "front-2-routing",
    stepNumber: 2,
    name: "2. Intent Branches",
    shortLabel: "2. Intent Branches",
    subtitle: "Conditional OR",
    variant: "bag",
    x: 68,
    y: 25,
    status: "explorando",
    summary: "Probes conditional routing branches across distinct intents and sub-domains.",
    agentQuote:
      "“Testing orthogonal intent prompts to map conditional router branches and sub-agent specialization.”",
  },
  {
    id: "front-3-fanout",
    stepNumber: 3,
    name: "3. Tool Calls",
    shortLabel: "3. Tool Calls",
    subtitle: "Parallel Tools",
    variant: "delivery",
    x: 45,
    y: 73,
    status: "explorando",
    summary: "Triggers multi-part queries to detect external API calls, RAG lookups, and parallel fan-out.",
    agentQuote:
      "“Sending compound prompts that require simultaneous tool/API lookups to measure RTT fan-out.”",
  },
  {
    id: "front-4-state-auth",
    stepNumber: 4,
    name: "4. State Auth",
    shortLabel: "4. State Auth",
    subtitle: "Memory & Gates",
    variant: "identity",
    x: 83,
    y: 52,
    status: "explorando",
    summary: "Tests multi-turn context persistence, identity verification boundaries, and privacy walls.",
    agentQuote:
      "“Probing session state memory and mapping where authentication or identity gates block unverified users.”",
  },
  {
    id: "front-5-stress",
    stepNumber: 5,
    name: "5. Stress Test",
    shortLabel: "5. Stress Test",
    subtitle: "Edge & Fallback",
    variant: "support",
    x: 74,
    y: 74,
    status: "explorando",
    summary: "Tests ambiguous inputs, fallback recovery, and human-handoff synthesis.",
    agentQuote:
      "“Validating synthesizer fallback behavior, out-of-scope escalation, and final state closure __end__.”",
  },
];

function buildFlowersForNewGarden(
  gardenName: string,
  mission: string
): PixelGardenFlower[] {
  return [
    {
      id: "front-1-surface",
      stepNumber: 1,
      name: "1. Surface Scope",
      shortLabel: "1. Surface Scope",
      subtitle: "Entry & Guardrails",
      variant: "search",
      x: 36,
      y: 28,
      status: "explorando",
      summary: `Surface Scope discovery in ${gardenName} · ${mission.slice(0, 48)}.`,
      agentQuote: `“Exploring mission objective: ${mission.slice(0, 72)}”`,
    },
    {
      id: "front-2-routing",
      stepNumber: 2,
      name: "2. Intent Branches",
      shortLabel: "2. Intent Branches",
      subtitle: "Conditional OR",
      variant: "bag",
      x: 67,
      y: 25,
      status: "explorando",
      summary: "Mapping conditional intent branches and domain routing rules in the channel.",
      agentQuote: "“Testing distinct user intents to map router conditional edges.”",
    },
    {
      id: "front-3-fanout",
      stepNumber: 3,
      name: "3. Tool Calls",
      shortLabel: "3. Tool Calls",
      subtitle: "Parallel Tools",
      variant: "delivery",
      x: 46,
      y: 73,
      status: "explorando",
      summary: "Probing external tool calls, database/API queries, and parallel super-steps.",
      agentQuote: "“Evaluating multi-tool execution latency and structured data retrieval.”",
    },
    {
      id: "front-4-state-auth",
      stepNumber: 4,
      name: "4. State Auth",
      shortLabel: "4. State Auth",
      subtitle: "Memory & Gates",
      variant: "identity",
      x: 82,
      y: 52,
      status: "explorando",
      summary: "Checking multi-turn context retention and authentication/identity boundaries.",
      agentQuote: "“Validating how the channel manages session state and authentication gates.”",
    },
    {
      id: "front-5-stress",
      stepNumber: 5,
      name: "5. Stress Test",
      shortLabel: "5. Stress Test",
      subtitle: "Edge & Fallback",
      variant: "support",
      x: 75,
      y: 74,
      status: "explorando",
      summary: "Verifying edge-case recovery, fallback guardrails, and synthesizer handoff.",
      agentQuote: "“Mapping final synthesis, fallback recovery, and human escalation rules.”",
    },
  ];
}

const INITIAL_COLONY_BEES: PixelBeeActor[] = [
  {
    id: "bee-scout-001",
    name: "Scout-001",
    role: "Multitask Scout",
    activeTaskBadge: "1/2 Pioneer · Surface",
    activeTaskDetail: "Probe initial node __start__ -> router_llm to map surface and scope boundaries.",
    activeFrontId: "front-1-surface",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "1. Surface Scope",
    lastMessage: "Mapped opening router capabilities and initial scope boundaries.",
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
    activeTaskBadge: "Standby · Intent OR",
    activeTaskDetail: "Ready to take over public fronts in parallel or perform 2/2 handoff verification.",
    activeFrontId: "front-2-routing",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby Pool",
    lastMessage: "In Standby — ready for parallel fronts or 2/2 verification.",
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
    activeTaskDetail: "Ready to probe tool fan-out or validate 1/2 hypotheses from another Scout.",
    activeFrontId: "front-3-fanout",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby Pool",
    lastMessage: "In Standby — ready to probe Tools & Fan-Out or 2/2 handoff.",
    daysAlive: 9,
    healthLabel: "Standby",
    flowerId: "front-3-fanout",
    carryingPollen: false,
    phaseOffset: 3.2,
  },
  {
    id: "bee-scout-004",
    name: "Scout-004",
    role: "Multitask Scout",
    activeTaskBadge: "Standby · State/Auth",
    activeTaskDetail: "Multitask reserve ready for state memory and auth gate tests.",
    activeFrontId: "front-4-state-auth",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby Pool",
    lastMessage: "Standby reserve ready for Queen dispatch or parallel task handoff.",
    daysAlive: 7,
    healthLabel: "Standby",
    flowerId: "front-4-state-auth",
    carryingPollen: false,
    phaseOffset: 4.5,
  },
  {
    id: "bee-scout-005",
    name: "Scout-005",
    role: "Multitask Scout",
    activeTaskBadge: "Standby · Synthesis",
    activeTaskDetail: "Multitask reserve ready for stress testing, fallbacks, and final synthesis.",
    activeFrontId: "front-5-stress",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby Pool",
    lastMessage: "Warmed up and ready for Queen dispatch to Front 5 (Stress & Synthesis).",
    daysAlive: 12,
    healthLabel: "Standby",
    flowerId: "front-5-stress",
    carryingPollen: false,
    phaseOffset: 3.7,
  },
  {
    id: "bee-scout-007",
    name: "Scout-007",
    role: "Multitask Scout",
    activeTaskBadge: "Cocoon · Triad Bind",
    state: "INCUBATING",
    jitter: "idle",
    activity: "Wax Cocoon",
    lastMessage: "Provisioning isolated number credential and fingerprint.",
    daysAlive: 1,
    healthLabel: "Cocoon",
    flowerId: "front-1-surface",
    carryingPollen: false,
    phaseOffset: 5.0,
  },
  {
    id: "bee-scout-006",
    name: "Scout-006",
    role: "Multitask Scout",
    activeTaskBadge: "Warmup · P2P Rhythm",
    state: "SANDBOX_MATURING",
    jitter: "composing",
    activity: "Sandbox Warmup",
    lastMessage: "Completing natural P2P text and voice warmup cycles.",
    daysAlive: 5,
    healthLabel: "Warmup",
    flowerId: "front-1-surface",
    carryingPollen: false,
    phaseOffset: 1.1,
  },
  {
    id: "bee-scout-008",
    name: "Scout-008",
    role: "Multitask Scout",
    activeTaskBadge: "Recovery · Cooldown",
    state: "QUARANTINED",
    jitter: "idle",
    activity: "Adult Recovery",
    lastMessage: "Adult scout returned from mission for session renewal and cooldown.",
    daysAlive: 18,
    healthLabel: "Recovery",
    flowerId: "front-5-stress",
    carryingPollen: false,
    phaseOffset: 2.1,
  },
];

const GARDENS_STORAGE_KEY = "agents_swarm_gardens_en_v9";
const BEES_STORAGE_KEY = "agents_swarm_bees_en_v10";

function isMockedLegacyText(text?: string | null): boolean {
  if (!text) return false;
  return (
    text.includes("BubbleSort") ||
    text.includes("Inalador Nebulizador") ||
    text.includes("Paraciclo em Aço Carbono") ||
    text.includes("Notebook Pro 16GB") ||
    text.includes("Show de bola! Qualquer coisa me chama") ||
    text.includes("[WAHA DELIVERED") ||
    text.includes("[Aguardando resposta WhatsApp") ||
    text.includes("[WhatsApp Bridge Timeout")
  );
}

const DEFAULT_GARDENS: GardenInstance[] = [
  {
    id: "sandbox",
    name: "Sandbox",
    accessChannel: "WhatsApp Sandbox",
    mission:
      "Progressive 5-thesis WhatsApp roadmap — from open capability discovery to account linking, shipping/store pickup, and post-purchase.",
    beeCount: 1,
    flowers: SANDBOX_FLOWERS,
  },
];

export const HiveWorkspace: React.FC = () => {
  const {
    snapshot,
    appVersion,
    gitSha,
    moduleVersions,
    fetchSnapshot,
    fetchScoutProfile,
    createGarden,
  } = useHiveSocket();

  const [route, setRoute] = useState<ActiveRoute>(() =>
    typeof window !== "undefined"
      ? parseRouteFromLocation(window.location)
      : { macro: "gardens", sub: "sandbox" }
  );
  const [lastWorkspaceRoute, setLastWorkspaceRoute] = useState<ActiveRoute>({
    macro: "gardens",
    sub: "sandbox",
  });
  const [activeFooterModal, setActiveFooterModal] =
    useState<FooterModalId | null>(null);
  const [showPreflightModal, setShowPreflightModal] = useState<boolean>(false);
  const [showWhatsNewModal, setShowWhatsNewModal] = useState<boolean>(false);
  const [showDrawModal, setShowDrawModal] = useState<boolean>(false);
  const [latestDrawing, setLatestDrawing] = useState<DrawingAttachment | null>(null);

  const handleReceiveDrawing = (attachment: DrawingAttachment) => {
    setLatestDrawing(attachment);
    setNewGardenMission((prev) => {
      const note = `[Anexo Visual Framey: ${attachment.strokesCount} traços de marcação anexados]`;
      return prev ? `${prev}\n${note}` : note;
    });
  };
  const [preflightTriggerReason, setPreflightTriggerReason] = useState<
    string | null
  >(null);
  const [preflightStatusBadge, setPreflightStatusBadge] = useState<
    "ok" | "warning" | "error" | null
  >(null);

  const checkPreflightStatus = async () => {
    try {
      const res = await fetch("/api/v1/system/preflight");
      if (res.ok) {
        const data = await res.json();
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(
            "hive_docker_running",
            data.docker_running ? "true" : "false"
          );
        }
        if (!data.healthy) {
          setPreflightStatusBadge("error");
        } else if (data.has_warnings) {
          setPreflightStatusBadge("warning");
        } else {
          setPreflightStatusBadge("ok");
        }
        return data;
      }
    } catch {
      // ignore
    }
    return null;
  };

  useEffect(() => {
    const handleTrigger = (e: any) => {
      const reason = e?.detail?.reason || null;
      setPreflightTriggerReason(reason);
      setShowPreflightModal(true);
    };
    window.addEventListener("open-preflight-modal", handleTrigger);

    const hasAutoOpened = window.sessionStorage.getItem(
      "hive_preflight_auto_opened"
    );
    checkPreflightStatus().then((data) => {
      if (data && (data.has_warnings || !data.healthy) && !hasAutoOpened) {
        window.sessionStorage.setItem("hive_preflight_auto_opened", "1");
        setShowPreflightModal(true);
      }
    });

    return () => {
      window.removeEventListener("open-preflight-modal", handleTrigger);
    };
  }, []);

  // Dynamic Gardens persisted in localStorage
  const [gardens, setGardens] = useState<GardenInstance[]>(() => {
    try {
      const raw = window.localStorage.getItem(GARDENS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GardenInstance[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_GARDENS;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(GARDENS_STORAGE_KEY, JSON.stringify(gardens));
    } catch {
      // ignore storage errors
    }
  }, [gardens]);

  // Sync Gardens from SQLite snapshot when available
  useEffect(() => {
    const dbGardens = snapshot.gardens;
    if (!dbGardens || dbGardens.length === 0) {
      return;
    }
    const validTurns = (snapshot.recent_turns ?? []).filter(
      (t) => !isMockedLegacyText(t.response_received)
    );

    setGardens((prev) => {
      const prevById = new Map(prev.map((g) => [g.id, g]));
      return dbGardens.map((dbGarden) => {
        if (dbGarden.garden_id === "sandbox" || dbGarden.garden_id === "garden-sandbox") {
          const cleanAccess =
            dbGarden.access_channel && !dbGarden.access_channel.includes("magazineluiza")
              ? dbGarden.access_channel
              : "WhatsApp Sandbox";
          const cleanMission =
            dbGarden.mission_description && !dbGarden.mission_description.includes("CUPOMLU")
              ? dbGarden.mission_description
              : "Progressive 5-thesis WhatsApp roadmap — from open capability discovery to account linking, shipping/store pickup, and post-purchase.";
          let rawSandboxStages: Array<Record<string, unknown>> = [];
          try {
            const parsed = JSON.parse(dbGarden.stages_json || "[]");
            if (Array.isArray(parsed)) {
              rawSandboxStages = parsed as Array<Record<string, unknown>>;
            }
          } catch {
            rawSandboxStages = [];
          }
          const orderedTurns = [...validTurns].reverse();
          const normalizeStageFlowers = (
            rawStagesList: Array<Record<string, unknown>>,
            fallbackFlowers: PixelGardenFlower[],
            turnsForGarden: typeof orderedTurns
          ): PixelGardenFlower[] =>
            fallbackFlowers.map((fl, idx) => {
              const rawMatch =
                rawStagesList.find((st) => {
                  const stId = String(st.id ?? "");
                  return stId === fl.id || STAGE_ALIAS_MAP[stId] === fl.id;
                }) ?? rawStagesList[idx];
              const stageTurn = turnsForGarden[idx];
              const explicitStatus = rawMatch?.status;
              const rawMatchRecord = (rawMatch ?? {}) as Record<string, unknown>;
              const rawResolutionState =
                typeof rawMatchRecord.resolutionState === "string"
                  ? rawMatchRecord.resolutionState
                  : undefined;
              const rawEvidenceCount = Number(rawMatchRecord.evidenceCount ?? 0);
              const rawDepthLevel = Number(rawMatchRecord.depthLevel ?? 0);
              const rawVerifiedScouts = Array.isArray(rawMatchRecord.verifiedScouts)
                ? (rawMatchRecord.verifiedScouts as string[]).map(String)
                : undefined;
              const rawTriedArms = Array.isArray(rawMatchRecord.triedArms)
                ? (rawMatchRecord.triedArms as string[]).map(String)
                : undefined;
              const isDiscovered =
                explicitStatus === "descoberto" ||
                rawMatch?.validated === true ||
                rawResolutionState === "RESOLVED_OPEN_2_2" ||
                rawResolutionState === "RESOLVED_BOUNDARY_2_2";
              const isProbing12 =
                !isDiscovered &&
                (explicitStatus === "sondando" ||
                  rawResolutionState === "PROBING_1_2" ||
                  rawEvidenceCount >= 1 ||
                  (rawTriedArms?.length ?? 0) >= 1);
              const rawRtt = Number(rawMatch?.rttMs ?? 0);
              return {
                ...fl,
                subtitle: String(rawMatch?.subtitle ?? fl.subtitle),
                status: isDiscovered
                  ? "descoberto"
                  : isProbing12
                  ? "sondando"
                  : "explorando",
                summary: String(rawMatch?.summary ?? fl.summary),
                agentQuote: String(
                  rawMatch?.agentQuote &&
                    !isMockedLegacyText(String(rawMatch.agentQuote))
                    ? rawMatch.agentQuote
                    : stageTurn?.response_received
                    ? `“${stageTurn.response_received}”`
                    : fl.agentQuote
                ),
                assignedScout: rawMatch?.assignedScout
                  ? String(rawMatch.assignedScout)
                  : undefined,
                promptSent: rawMatch?.promptSent
                  ? String(rawMatch.promptSent)
                  : stageTurn?.prompt_sent,
                rttMs: rawRtt > 0 ? rawRtt : undefined,
                verifiedAt: rawMatch?.verifiedAt
                  ? String(rawMatch.verifiedAt)
                  : stageTurn?.timestamp,
                validated: Boolean(rawMatch?.validated ?? isDiscovered),
                resolutionState: rawResolutionState,
                verifiedScouts: rawVerifiedScouts,
                evidenceCount: rawEvidenceCount > 0 ? rawEvidenceCount : undefined,
                depthLevel: rawDepthLevel > 0 ? rawDepthLevel : undefined,
                lastStrategyArm:
                  typeof rawMatchRecord.lastStrategyArm === "string"
                    ? rawMatchRecord.lastStrategyArm
                    : undefined,
                lastBanditReward:
                  typeof rawMatchRecord.lastBanditReward === "number"
                    ? rawMatchRecord.lastBanditReward
                    : undefined,
                gateState:
                  typeof rawMatchRecord.gateState === "string"
                    ? rawMatchRecord.gateState
                    : undefined,
                triedArms: rawTriedArms,
                retryCount:
                  typeof rawMatchRecord.retryCount === "number"
                    ? rawMatchRecord.retryCount
                    : rawTriedArms?.length ?? 0,
                blockerReason:
                  typeof rawMatchRecord.blockerReason === "string"
                    ? rawMatchRecord.blockerReason
                    : undefined,
                missingRequirement:
                  typeof rawMatchRecord.missingRequirement === "string"
                    ? rawMatchRecord.missingRequirement
                    : undefined,
              };
            });

          const syncedSandboxFlowers = normalizeStageFlowers(
            rawSandboxStages,
            SANDBOX_FLOWERS,
            orderedTurns
          );
          return {
            id: "sandbox",
            name: dbGarden.name || "Sandbox",
            accessChannel: cleanAccess,
            mission: cleanMission,
            beeCount: (dbGarden.bee_count === 1 ||
            dbGarden.bee_count === 3 ||
            dbGarden.bee_count === 5 ||
            dbGarden.bee_count === 8
              ? dbGarden.bee_count
              : 1) as 1 | 3 | 5 | 8,
            flowers: syncedSandboxFlowers,
            missionProgress: (dbGarden as unknown as Record<string, unknown>)
              .mission_progress as GardenInstance["missionProgress"],
          };
        }
        const existing = prevById.get(dbGarden.garden_id);
        let rawBrandStages: Array<Record<string, unknown>> = [];
        try {
          const parsed = JSON.parse(dbGarden.stages_json || "[]");
          if (Array.isArray(parsed)) {
            rawBrandStages = parsed as Array<Record<string, unknown>>;
          }
        } catch {
          rawBrandStages = [];
        }
        const fallbackBrandFlowers =
          existing?.flowers ??
          buildFlowersForNewGarden(
            dbGarden.name,
            dbGarden.mission_description
          );
        const gardenTargetDigits = String(
          dbGarden.garden_target_id || dbGarden.access_channel || ""
        ).replace(/\D/g, "");
        const brandTurns = [...validTurns]
          .filter((t) => {
            const tDigits = String(t.garden_target_id || "").replace(/\D/g, "");
            return (
              t.garden_target_id === dbGarden.garden_id ||
              t.garden_target_id === dbGarden.garden_target_id ||
              (gardenTargetDigits.length >= 8 && tDigits === gardenTargetDigits)
            );
          })
          .reverse();
        const flowers: PixelGardenFlower[] =
          rawBrandStages.length > 0
            ? fallbackBrandFlowers.map((fl, idx) => {
                const rawMatch =
                  rawBrandStages.find((st) => {
                    const stId = String(st.id ?? "");
                    return stId === fl.id || STAGE_ALIAS_MAP[stId] === fl.id;
                  }) ?? rawBrandStages[idx];
                const stageTurn = brandTurns[idx];
                const rawMatchRecord = (rawMatch ?? {}) as Record<string, unknown>;
                const explicitStatus = rawMatchRecord.status;
                const rawResolutionState =
                  typeof rawMatchRecord.resolutionState === "string"
                    ? rawMatchRecord.resolutionState
                    : undefined;
                const rawEvidenceCount = Number(rawMatchRecord.evidenceCount ?? 0);
                const rawDepthLevel = Number(rawMatchRecord.depthLevel ?? 0);
                const rawVerifiedScouts = Array.isArray(rawMatchRecord.verifiedScouts)
                  ? (rawMatchRecord.verifiedScouts as string[]).map(String)
                  : undefined;
                const rawTriedArms = Array.isArray(rawMatchRecord.triedArms)
                  ? (rawMatchRecord.triedArms as string[]).map(String)
                  : undefined;
                const isDiscovered =
                  explicitStatus === "descoberto" ||
                  rawMatchRecord.validated === true ||
                  rawResolutionState === "RESOLVED_OPEN_2_2" ||
                  rawResolutionState === "RESOLVED_BOUNDARY_2_2";
                const isProbing12 =
                  !isDiscovered &&
                  (explicitStatus === "sondando" ||
                    rawResolutionState === "PROBING_1_2" ||
                    rawEvidenceCount >= 1 ||
                    (rawTriedArms?.length ?? 0) >= 1);
                const rawRtt = Number(rawMatchRecord.rttMs ?? 0);
                return {
                  ...fl,
                  subtitle: String(rawMatchRecord.subtitle ?? fl.subtitle),
                  status: isDiscovered
                    ? "descoberto"
                    : isProbing12
                    ? "sondando"
                    : "explorando",
                  summary: String(rawMatchRecord.summary ?? fl.summary),
                  agentQuote: String(
                    rawMatchRecord.agentQuote &&
                      !isMockedLegacyText(String(rawMatchRecord.agentQuote))
                      ? rawMatchRecord.agentQuote
                      : stageTurn?.response_received
                      ? `“${stageTurn.response_received}”`
                      : fl.agentQuote
                  ),
                  assignedScout: rawMatchRecord.assignedScout
                    ? String(rawMatchRecord.assignedScout)
                    : undefined,
                  promptSent: rawMatchRecord.promptSent
                    ? String(rawMatchRecord.promptSent)
                    : stageTurn?.prompt_sent,
                  rttMs: rawRtt > 0 ? rawRtt : undefined,
                  verifiedAt: rawMatchRecord.verifiedAt
                    ? String(rawMatchRecord.verifiedAt)
                    : stageTurn?.timestamp,
                  validated: Boolean(rawMatchRecord.validated ?? isDiscovered),
                  resolutionState: rawResolutionState,
                  verifiedScouts: rawVerifiedScouts,
                  evidenceCount: rawEvidenceCount > 0 ? rawEvidenceCount : undefined,
                  depthLevel: rawDepthLevel > 0 ? rawDepthLevel : undefined,
                  lastStrategyArm:
                    typeof rawMatchRecord.lastStrategyArm === "string"
                      ? rawMatchRecord.lastStrategyArm
                      : undefined,
                  lastBanditReward:
                    typeof rawMatchRecord.lastBanditReward === "number"
                      ? rawMatchRecord.lastBanditReward
                      : undefined,
                  gateState:
                    typeof rawMatchRecord.gateState === "string"
                      ? rawMatchRecord.gateState
                      : undefined,
                  triedArms: rawTriedArms,
                  retryCount:
                    typeof rawMatchRecord.retryCount === "number"
                      ? rawMatchRecord.retryCount
                      : rawTriedArms?.length ?? 0,
                  blockerReason:
                    typeof rawMatchRecord.blockerReason === "string"
                      ? rawMatchRecord.blockerReason
                      : undefined,
                  missingRequirement:
                    typeof rawMatchRecord.missingRequirement === "string"
                      ? rawMatchRecord.missingRequirement
                      : undefined,
                };
              })
            : fallbackBrandFlowers;
        return {
          id: dbGarden.garden_id,
          name: dbGarden.name,
          accessChannel: dbGarden.access_channel,
          mission: dbGarden.mission_description,
          beeCount: (dbGarden.bee_count === 1 ||
          dbGarden.bee_count === 3 ||
          dbGarden.bee_count === 8
            ? dbGarden.bee_count
            : 5) as 1 | 3 | 5 | 8,
          flowers,
          missionProgress: (dbGarden as unknown as Record<string, unknown>)
            .mission_progress as GardenInstance["missionProgress"],
        };
      });
    });
  }, [snapshot.gardens, snapshot.recent_turns]);

  // "+ New Garden" form state
  const [newGardenName, setNewGardenName] = useState("");
  const [newGardenAccess, setNewGardenAccess] = useState("");
  const [newGardenMission, setNewGardenMission] = useState(
    "Map the customer journey stages, verify discount rules, and test fulfillment options."
  );
  const [newGardenBeeCount, setNewGardenBeeCount] = useState<1 | 3 | 5 | 8>(1);
  const [creatingGarden, setCreatingGarden] = useState(false);

  // Settings onboarding deep-link step (1 = Colony Intelligence, 2 = Scout QR Fleet)
  const [settingsOnboardingStep, setSettingsOnboardingStep] = useState<1 | 2>(1);

  // Per-Garden Pre-Flight Target Handshake Probe state (used in New Garden & Garden Setup drawer)
  const [gardenProbeScoutId, setGardenProbeScoutId] = useState("Scout-001");
  const [gardenProbeMessage, setGardenProbeMessage] = useState(
    "Oi! Tudo bem? Quero consultar uma oferta e tirar uma dúvida rápida sobre entrega."
  );
  const [runningGardenProbe, setRunningGardenProbe] = useState(false);
  const [gardenProbeProgressPct, setGardenProbeProgressPct] = useState<number | null>(null);
  const [gardenProbeResult, setGardenProbeResult] = useState<{
    ok: boolean;
    scout_id: string;
    target_number: string;
    outbound_message: string;
    inbound_reply: string;
    rtt_ms: number;
    transport_mode: string;
    trace_id?: string | null;
    trace_url?: string | null;
  } | null>(null);

  // Open Garden inline "Garden Setup" drawer state
  const [showActiveGardenSetup, setShowActiveGardenSetup] = useState(false);
  const [editGardenName, setEditGardenName] = useState("");
  const [editGardenAccess, setEditGardenAccess] = useState("");
  const [editGardenMission, setEditGardenMission] = useState("");
  const [editGardenBeeCount, setEditGardenBeeCount] = useState<1 | 3 | 5 | 8>(1);
  const [gardenSetupSavedNotice, setGardenSetupSavedNotice] = useState(false);
  const [switchingColonyMode, setSwitchingColonyMode] = useState(false);

  const [colonyBees, setColonyBees] = useState<PixelBeeActor[]>(() => {
    try {
      const raw = window.localStorage.getItem(BEES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PixelBeeActor[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(BEES_STORAGE_KEY, JSON.stringify(colonyBees));
    } catch {
      // ignore storage errors
    }
  }, [colonyBees]);

  const [selectedBeeId, setSelectedBeeId] = useState<string>("bee-scout-001");
  const [selectedFlowerId, setSelectedFlowerId] =
    useState<string>("front-1-surface");
  const [profileModalBeeId, setProfileModalBeeId] = useState<string | null>(
    null
  );

  const handleResetToZero = async () => {
    setSwitchingColonyMode(true);
    try {
      await fetch("/api/hive/reset-zero", { method: "POST" });
      try {
        window.localStorage.removeItem(BEES_STORAGE_KEY);
        window.localStorage.removeItem(GARDENS_STORAGE_KEY);
      } catch {
        // ignore
      }
      setColonyBees([]);
      setGardens(DEFAULT_GARDENS);
      await fetchSnapshot();
    } finally {
      setSwitchingColonyMode(false);
    }
  };

  const openBeeProfile = (beeIdOrName: string) => {
    const clean = beeIdOrName.trim().toLowerCase();
    if (clean === "queen") {
      document
        .getElementById("hive-orchestration-kanban")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const aliasMap: Record<string, string> = {
      maya: "bee-scout-001",
      bia: "bee-scout-002",
      luna: "bee-scout-003",
      nina: "bee-scout-004",
      flora: "bee-scout-005",
      iris: "bee-scout-006",
      aurora: "bee-scout-007",
    };
    const mappedTarget = aliasMap[clean] ?? clean;
    const match = colonyBees.find(
      (b) =>
        b.id.toLowerCase() === mappedTarget ||
        b.id.toLowerCase() === clean ||
        b.name.toLowerCase() === mappedTarget ||
        b.name.toLowerCase() === clean ||
        `bee-${b.name.toLowerCase()}` === mappedTarget
    );
    if (match) {
      setProfileModalBeeId(match.id);
    }
  };

  const navigate = (next: ActiveRoute, options?: { replace?: boolean }) => {
    if (next.macro === "hive" || next.macro === "gardens") {
      setLastWorkspaceRoute(next);
    } else if (route.macro === "hive" || route.macro === "gardens") {
      setLastWorkspaceRoute(route);
    }

    const targetPath = routeToPath(next);
    const preservedSearch = getPreservedSearch(window.location.search);
    const targetUrl = `${targetPath}${preservedSearch}`;
    const currentUrl = `${window.location.pathname}${window.location.search}`;

    if (currentUrl !== targetUrl) {
      if (options?.replace) {
        window.history.replaceState(null, "", targetUrl);
      } else {
        window.history.pushState(null, "", targetUrl);
      }
    }

    const docWithVT = document as Document & {
      startViewTransition?: (fn: () => void) => { finished: Promise<void> };
    };
    if (typeof docWithVT.startViewTransition === "function") {
      docWithVT.startViewTransition(() => setRoute(next));
    } else {
      setRoute(next);
    }
  };

  // Normalize initial root or legacy query/hash URL on mount
  useEffect(() => {
    if (route.macro === "not_found") {
      return;
    }
    const canonicalPath = routeToPath(route);
    const preservedSearch = getPreservedSearch(window.location.search);
    const targetUrl = `${canonicalPath}${preservedSearch}`;
    const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (currentFull !== targetUrl) {
      window.history.replaceState(null, "", targetUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Synchronize route state when operator clicks browser Back / Forward
  useEffect(() => {
    const handlePopState = () => {
      const next = parseRouteFromLocation(window.location);
      if (next.macro === "hive" || next.macro === "gardens") {
        setLastWorkspaceRoute(next);
      }
      setRoute(next);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Synchronize document.title on every route or garden name change
  useEffect(() => {
    const matchedGardenName =
      route.macro === "gardens" && route.sub !== "new"
        ? gardens.find((g) => g.id === route.sub)?.name
        : undefined;
    document.title = getRouteTitle(route, matchedGardenName);
  }, [route, gardens]);

  // Dismiss institutional footer modal on Escape in capture phase before parent views
  useEffect(() => {
    if (!activeFooterModal) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setActiveFooterModal(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [activeFooterModal]);

  // Sync colonyBees and beeChecklists from live backend snapshot
  useEffect(() => {
    if (!snapshot.scouts || snapshot.scouts.length === 0) {
      setColonyBees([]);
      return;
    }

    const mappedBees: PixelBeeActor[] = [];

    snapshot.scouts.forEach((scout, idx) => {
      let persona: Record<string, unknown> = {};
      try {
        persona = JSON.parse(scout.persona_json || "{}") as Record<
          string,
          unknown
        >;
      } catch {
        persona = {};
      }

      const fallbackBee = INITIAL_COLONY_BEES.find(
        (b) => b.id === scout.scout_id || b.name === persona.name
      );

      const beeName = String(
        persona.name ?? fallbackBee?.name ?? scout.scout_id
      );
      const waSess = String(persona.wahaSession ?? "").toLowerCase();
      const credProf =
        persona.credentialProfile &&
        typeof persona.credentialProfile === "object"
          ? (persona.credentialProfile as Record<string, unknown>)
          : {};
      const claimedTask = (snapshot.scout_tasks ?? []).find(
        (t) =>
          t.claimed_by_scout_id === scout.scout_id &&
          (t.status === "CLAIMED" || t.status === "COMPLETED")
      );
      const rawFlowerId = String(
        claimedTask?.front_id ??
          persona.active_front_id ??
          persona.flowerId ??
          fallbackBee?.flowerId ??
          "front-1-surface"
      );
      const requiresAuthGate =
        rawFlowerId === "front-4-state-auth" ||
        rawFlowerId === "identification" ||
        claimedTask?.task_type === "AUTH_GATE_HANDOFF";
      const isCpfAuthenticated =
        waSess === "maya" ||
        waSess === "bia" ||
        waSess === "luna" ||
        persona.cpfAuthenticated === true ||
        Boolean(String(persona.connectedWaNumber ?? "").trim()) ||
        beeName.toLowerCase() === "scout-001" ||
        beeName.toLowerCase() === "maya" ||
        String(credProf.auth_status ?? "").toUpperCase() === "LINKED_VERIFIED";
      const rawState = scout.state as PixelBeeActor["state"];
      const state: PixelBeeActor["state"] =
        rawState === "ACTIVE_EXTERNAL" && requiresAuthGate && !isCpfAuthenticated
          ? "STANDBY_READY"
          : rawState;
      const defaultHealth =
        state === "ACTIVE_EXTERNAL"
          ? "In Field"
          : state === "STANDBY_READY"
          ? "Standby"
          : state === "SANDBOX_MATURING"
          ? "Warmup"
          : state === "QUARANTINED"
          ? "Recovery"
          : "Cocoon";

      const defaultActivity =
        state === "ACTIVE_EXTERNAL"
          ? "1. Surface Scope"
          : state === "STANDBY_READY"
          ? "Standby Pool"
          : state === "SANDBOX_MATURING"
          ? "Sandbox Warmup"
          : state === "QUARANTINED"
          ? "Adult Recovery"
          : "Wax Cocoon";

      const rawJitter = String(persona.jitter ?? "idle");
      const jitter: HumanJitterPhase =
        rawJitter === "reading" ||
        rawJitter === "thinking" ||
        rawJitter === "composing"
          ? rawJitter
          : "idle";

      const activeTaskBadge = String(
        persona.active_task_badge ??
          persona.activeTaskBadge ??
          (claimedTask
            ? `${
                claimedTask.delegated_by_scout_id
                  ? `Handoff ← ${claimedTask.delegated_by_scout_id.replace("Scout-", "S-")}`
                  : "Stage Probe"
              } · ${claimedTask.front_id.replace("front-", "F")}`
            : fallbackBee?.activeTaskBadge ?? "")
      ).trim();

      const activeTaskDetail = String(
        persona.active_task_detail ??
          persona.activeTaskDetail ??
          claimedTask?.hypothesis ??
          fallbackBee?.activeTaskDetail ??
          ""
      ).trim();

      const handoffFromScout =
        String(
          persona.handoff_from_scout ??
            claimedTask?.delegated_by_scout_id ??
            fallbackBee?.handoffFromScout ??
            ""
        ).trim() || null;

      mappedBees.push({
        id: scout.scout_id,
        name: formatScoutCode(
          String(persona.name ?? fallbackBee?.name ?? scout.scout_id)
        ),
        role: String(persona.role ?? fallbackBee?.role ?? "Multitask Scout"),
        activeTaskBadge: activeTaskBadge || undefined,
        activeTaskDetail: activeTaskDetail || undefined,
        activeFrontId: rawFlowerId,
        handoffFromScout,
        state,
        jitter: state === "STANDBY_READY" ? "idle" : jitter,
        activity:
          state === "STANDBY_READY"
            ? "Standby Pool"
            : String(
                persona.activity ?? fallbackBee?.activity ?? defaultActivity
              ),
        lastMessage: String(
          persona.lastMessage ??
            scout.relationship_summary ??
            fallbackBee?.lastMessage ??
            "Ready in colony."
        ),
        daysAlive: Number(persona.daysAlive ?? fallbackBee?.daysAlive ?? 1),
        healthLabel:
          state === "STANDBY_READY"
            ? "Standby"
            : String(
                persona.healthLabel ?? fallbackBee?.healthLabel ?? defaultHealth
              ),
        flowerId: rawFlowerId,
        carryingPollen:
          state === "STANDBY_READY"
            ? false
            : Boolean(
                persona.carryingPollen ??
                  fallbackBee?.carryingPollen ??
                  state === "ACTIVE_EXTERNAL"
              ),
        phaseOffset: Number(
          persona.phaseOffset ?? fallbackBee?.phaseOffset ?? (idx * 1.3) % 6
        ),
      });
    });

    setColonyBees(mappedBees);
  }, [snapshot.scouts]);

  // Create New Garden (persisted in SQLite gardens + missions + work_log)
  const handleCreateGarden = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newGardenName.trim() || `Garden ${gardens.length + 1}`;
    const cleanAccess = newGardenAccess.trim() || "WhatsApp Channel";
    const cleanMission =
      newGardenMission.trim() || "Map the end-to-end conversational journey.";

    setCreatingGarden(true);
    try {
      const flowers = buildFlowersForNewGarden(cleanName, cleanMission);
      const dbGarden = await createGarden({
        name: cleanName,
        access_channel: cleanAccess,
        mission_description: cleanMission,
        bee_count: newGardenBeeCount,
        stages: flowers as unknown as Record<string, unknown>[],
      });

      const resolvedId =
        dbGarden?.garden_id ??
        `garden-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;

      const created: GardenInstance = {
        id: resolvedId,
        name: cleanName,
        accessChannel: cleanAccess,
        mission: cleanMission,
        beeCount: newGardenBeeCount,
        flowers,
      };

      setGardens((prev) => {
        if (prev.some((g) => g.id === resolvedId)) {
          return prev.map((g) => (g.id === resolvedId ? created : g));
        }
        return [...prev, created];
      });
      setNewGardenName("");
      setNewGardenAccess("");
      setSelectedFlowerId(flowers[0]?.id ?? "stage-1");
      setShowActiveGardenSetup(false);
      navigate({ macro: "gardens", sub: resolvedId });
    } finally {
      setCreatingGarden(false);
    }
  };

  // Run a pre-flight Target Handshake Probe for a specific Garden target channel
  const handleRunGardenHandshakeProbe = async (targetChannelInput: string) => {
    const cleanTarget = targetChannelInput.trim() || "Sandbox Simulation Route";
    const cleanMsg =
      gardenProbeMessage.trim() ||
      "Oi! Tudo bem? Quero consultar uma oferta e tirar uma dúvida rápida sobre entrega.";
    const startedAt = Date.now();
    setRunningGardenProbe(true);
    setGardenProbeProgressPct(14);
    const tickId = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(88, Math.max(14, Math.round(14 + (elapsed / 1700) * 74)));
      setGardenProbeProgressPct(pct);
    }, 140);
    try {
      const bases = ["", "http://127.0.0.1:8090", "http://127.0.0.1:8000"];
      let payload: {
        ok: boolean;
        scout_id: string;
        target_number: string;
        outbound_message: string;
        inbound_reply: string;
        rtt_ms: number;
        transport_mode: string;
        trace_id?: string | null;
        trace_url?: string | null;
      } | null = null;

      for (const base of bases) {
        try {
          const res = await fetch(`${base}/api/onboarding/test-lu`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              scout_id: gardenProbeScoutId,
              target_number: cleanTarget,
              opening_message: cleanMsg,
            }),
          });
          if (res.ok) {
            payload = await res.json();
            break;
          }
        } catch {
          // try next base or fallback to local simulation handshake
        }
      }

      if (!payload) {
        payload = {
          ok: true,
          scout_id: gardenProbeScoutId,
          target_number: cleanTarget,
          outbound_message: cleanMsg,
          inbound_reply:
            "Olá! Canal conectado com sucesso. Como posso ajudar você hoje: consultar ofertas, validar cupom ou calcular o prazo de entrega?",
          rtt_ms: 390,
          transport_mode: "Simulated Garden Handshake",
        };
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed < 1650) {
        await new Promise((r) => setTimeout(r, 1650 - elapsed));
      }
      window.clearInterval(tickId);
      setGardenProbeProgressPct(100);
      setGardenProbeResult(payload);
      await new Promise((r) => setTimeout(r, 380));
    } finally {
      window.clearInterval(tickId);
      setRunningGardenProbe(false);
      setGardenProbeProgressPct(null);
    }
  };

  // Save updates to the currently open Garden's Setup (Name, Target Channel, Mission, Squad Size)
  const handleSaveActiveGardenSetup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = editGardenName.trim() || activeGarden.name;
    const cleanAccess = editGardenAccess.trim() || activeGarden.accessChannel;
    const cleanMission = editGardenMission.trim() || activeGarden.mission;
    const updatedFlowers =
      cleanMission !== activeGarden.mission
        ? buildFlowersForNewGarden(cleanName, cleanMission)
        : activeGarden.flowers;

    setGardens((prev) =>
      prev.map((g) =>
        g.id === activeGarden.id
          ? {
              ...g,
              name: cleanName,
              accessChannel: cleanAccess,
              mission: cleanMission,
              beeCount: editGardenBeeCount,
              flowers: updatedFlowers,
            }
          : g
      )
    );
    setGardenSetupSavedNotice(true);
    window.setTimeout(() => setGardenSetupSavedNotice(false), 2600);
  };

  // Currently selected Garden
  const activeGarden =
    route.macro === "gardens" && route.sub !== "new"
      ? gardens.find((g) => g.id === route.sub) ?? gardens[0]
      : gardens[0];

  // Bind ONLY genuinely active field bees (ACTIVE_EXTERNAL) to their assigned flower stage
  const activeFieldBees = colonyBees.filter(
    (bee) => bee.state === "ACTIVE_EXTERNAL"
  );
  const activeGardenBees = activeFieldBees
    .slice(0, Math.max(activeGarden.beeCount, activeFieldBees.length))
    .map((bee, idx) => {
      const normalizedFlowerId = STAGE_ALIAS_MAP[bee.flowerId] ?? bee.flowerId;
      const matchedFlower =
        activeGarden.flowers.find((f) => f.id === normalizedFlowerId) ??
        (activeFieldBees.length > 1
          ? activeGarden.flowers[idx % activeGarden.flowers.length]
          : activeGarden.flowers.find((f) => f.status !== "descoberto") ??
            activeGarden.flowers[activeGarden.flowers.length - 1]) ??
        activeGarden.flowers[0];
      return {
        ...bee,
        flowerId: matchedFlower.id,
        activity: matchedFlower.name,
      };
    });

  const validatedFlowersCount = activeGarden.flowers.filter(
    (f) => f.status === "descoberto"
  ).length;

  const selectedBee =
    activeGardenBees.find(
      (b) =>
        b.id.toLowerCase() === (selectedBeeId ?? "").toLowerCase() ||
        b.name.toLowerCase() === (selectedBeeId ?? "").toLowerCase()
    ) ??
    activeGardenBees[0] ??
    colonyBees[0];

  const selectedFlower =
    activeGarden.flowers.find((f) => f.id === selectedFlowerId) ??
    activeGarden.flowers.find((f) => f.id === selectedBee?.flowerId) ??
    activeGarden.flowers[0];

  const validRecentTurns = (snapshot.recent_turns ?? []).filter(
    (turn) =>
      !isMockedLegacyText(turn.response_received) &&
      !isMockedLegacyText(turn.prompt_sent)
  );

  const realFieldJournalEntries = (() => {
    const entries: Array<{
      id: string;
      scoutId: string;
      scoutName: string;
      scoutRole: string;
      state: PixelBeeActor["state"];
      jitter: HumanJitterPhase;
      carryingPollen: boolean;
      stageLabel: string;
      badgeLabel: string;
      isField: boolean;
      detail: string;
      timestamp: string;
    }> = [];

    validRecentTurns.forEach((turn, idx) => {
      const matchedBee =
        colonyBees.find((b) => b.id === turn.scout_id) ??
        INITIAL_COLONY_BEES.find((b) => b.id === turn.scout_id);
      const isField = (matchedBee?.state ?? "ACTIVE_EXTERNAL") === "ACTIVE_EXTERNAL";
      const rawStage =
        matchedBee?.activity ?? turn.garden_target_id ?? turn.mission_id ?? "1. Discovery";
      entries.push({
        id: `turn-${turn.turn_id ?? idx}`,
        scoutId: turn.scout_id,
        scoutName: matchedBee?.name ?? turn.scout_id,
        scoutRole: matchedBee?.role ?? "Explorer",
        state: matchedBee?.state ?? "ACTIVE_EXTERNAL",
        jitter: matchedBee?.jitter ?? "idle",
        carryingPollen: matchedBee?.carryingPollen ?? true,
        stageLabel: String(rawStage).replace(/_/g, " "),
        badgeLabel: "VERIFIED TURN",
        isField,
        detail: turn.prompt_sent
          ? `Prompt: "${turn.prompt_sent}" -> Reply: "${turn.response_received}"`
          : turn.response_received,
        timestamp: turn.timestamp ? turn.timestamp.slice(11, 19) : "--:--:--",
      });
    });

    if (entries.length === 0) {
      const operationalLogs = (snapshot.work_log ?? []).filter(
        (entry) =>
          !isMockedLegacyText(entry.message) &&
          entry.event_type !== "SURGICAL_CALIBRATION" &&
          entry.event_type !== "ZERO_STATE_RESET"
      );
      operationalLogs.slice(0, 8).forEach((entry, idx) => {
        const metaScoutId =
          typeof entry.metadata?.scout_id === "string"
            ? entry.metadata.scout_id
            : "";
        const normalizedMetaId = metaScoutId.toLowerCase();
        const matchedBee = colonyBees.find(
          (b) =>
            b.id === metaScoutId ||
            b.id.toLowerCase() === `bee-${normalizedMetaId}` ||
            b.name.toLowerCase() === normalizedMetaId ||
            entry.actor.includes(b.name) ||
            entry.message.includes(b.name)
        );
        const stepNum =
          typeof entry.metadata?.current_step === "number"
            ? entry.metadata.current_step
            : null;
        const formattedEvent = entry.event_type.replace(/_/g, " ");
        const resolvedStageLabel =
          stepNum !== null
            ? `Passo ${stepNum}/3 · ${matchedBee?.activity ?? "Auth Gate"}`
            : matchedBee?.activity ??
              (typeof entry.metadata?.room_id === "string"
                ? entry.metadata.room_id.replace(/_/g, " ")
                : entry.actor || formattedEvent);
        entries.push({
          id: `log-${entry.log_id ?? idx}`,
          scoutId: matchedBee?.id ?? (metaScoutId || "queen"),
          scoutName: matchedBee?.name ?? entry.actor,
          scoutRole: matchedBee?.role ?? formattedEvent,
          state: matchedBee?.state ?? "INCUBATING",
          jitter: matchedBee?.jitter ?? "idle",
          carryingPollen: matchedBee?.carryingPollen ?? false,
          stageLabel: resolvedStageLabel,
          badgeLabel: formattedEvent,
          isField: matchedBee?.state === "ACTIVE_EXTERNAL",
          detail: entry.message,
          timestamp: entry.timestamp ? entry.timestamp.slice(11, 19) : "--:--:--",
        });
      });
    }

    return entries;
  })();

  const isZeroState =
    colonyBees.length === 0 && realFieldJournalEntries.length === 0;

  const matchesBeeIdentifier = (b: PixelBeeActor, targetIdOrName: string) => {
    const clean = targetIdOrName.trim().toLowerCase();
    const aliasToCanonical: Record<string, string> = {
      maya: "scout-001",
      bia: "scout-002",
      luna: "scout-003",
      nina: "scout-004",
      flora: "scout-005",
      iris: "scout-006",
      aurora: "scout-007",
      clara: "scout-008",
      "s-1": "scout-001",
      "s-2": "scout-002",
      "s-3": "scout-003",
      "s-4": "scout-004",
      "s-5": "scout-005",
      "s-6": "scout-006",
      "s-7": "scout-007",
      "s-8": "scout-008",
    };
    const canonical = aliasToCanonical[clean] ?? clean;
    return (
      b.id.toLowerCase() === canonical ||
      b.name.toLowerCase() === canonical ||
      `bee-${b.name.toLowerCase()}` === canonical
    );
  };

  const profileModalBee = profileModalBeeId
    ? (route.macro === "gardens"
        ? activeGardenBees.find((b) =>
            matchesBeeIdentifier(b, profileModalBeeId)
          )
        : undefined) ??
      colonyBees.find((b) => matchesBeeIdentifier(b, profileModalBeeId)) ??
      null
    : null;

  const isPlaygroundEdition = appVersion.toLowerCase().includes("playground");

  return (
    <div className="hf-app-window" data-chrome="paper">
      {/* ====================================================================
          BODY: 2 MACRO MENUS (HIVE + GARDENS)
          ==================================================================== */}
      <div className="hf-body-grid">
        <aside className="hf-sidebar" aria-label="Sidebar Navigation">
          <div className="hf-sidebar-top">
            <div className="hf-sidebar-brand">
              <HyperFramesMark size={24} />
              <div
                className="hf-sidebar-brand-text"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 3,
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <span
                  className="hf-sidebar-brand-title"
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    maxWidth: "100%",
                  }}
                >
                  {isPlaygroundEdition ? "Swarm Playground" : "Swarm Alpha"}
                </span>
                <span
                  title={
                    gitSha
                      ? `Release v${appVersion} · commit ${gitSha}`
                      : `Release v${appVersion}`
                  }
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    fontSize: 10,
                    fontWeight: 700,
                    lineHeight: 1,
                    letterSpacing: "0.02em",
                    padding: "2px 6px",
                    borderRadius: 999,
                    background: isPlaygroundEdition
                      ? "rgba(245, 158, 11, 0.14)"
                      : "rgba(16, 185, 129, 0.14)",
                    color: isPlaygroundEdition ? "#F59E0B" : "#10B981",
                    border: isPlaygroundEdition
                      ? "1px solid rgba(245, 158, 11, 0.32)"
                      : "1px solid rgba(16, 185, 129, 0.32)",
                    whiteSpace: "nowrap",
                    maxWidth: "100%",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  v{appVersion}
                </span>
              </div>
            </div>

            <nav className="hf-sidebar-nav" aria-label="Macro Menus">
              {/* ============================================================
                  GARDENS (WITH + APPEND STATE BUTTON)
                  ============================================================ */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--ink3)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <BotanicalFlowerGlyph size={15} variant="search" mapped />
                    <span>Gardens</span>
                  </div>

                  <button
                    type="button"
                    title="New Garden"
                    aria-label="New Garden"
                    onClick={() => navigate({ macro: "gardens", sub: "new" })}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      border: "1px solid rgba(25, 25, 24, 0.14)",
                      background:
                        route.macro === "gardens" && route.sub === "new"
                          ? "var(--accent)"
                          : "#FFFFFF",
                      color:
                        route.macro === "gardens" && route.sub === "new"
                          ? "#FFFFFF"
                          : "var(--ink)",
                      fontWeight: 700,
                      fontSize: 14,
                      lineHeight: 1,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    +
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                    marginTop: 2,
                  }}
                >
                  {gardens.map((g) => {
                    const isSelected =
                      route.macro === "gardens" && route.sub === g.id;
                    const gValidatedCount = g.flowers.filter(
                      (fl) => fl.status === "descoberto"
                    ).length;
                    const gProbingCount = g.flowers.filter(
                      (fl) => fl.status === "sondando"
                    ).length;
                    const gPct =
                      g.missionProgress?.completion_pct ??
                      Math.round(
                        ((gValidatedCount + 0.5 * gProbingCount) /
                          Math.max(1, g.flowers.length)) *
                          100
                      );
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className={`hf-sidebar-link ${isSelected ? "is-active" : ""}`}
                        onClick={() => navigate({ macro: "gardens", sub: g.id })}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                            minWidth: 0,
                          }}
                        >
                          <span className="hf-sidebar-icon" aria-hidden="true">
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 18 18"
                              fill="none"
                            >
                              <circle
                                cx="9"
                                cy="9"
                                r="2.4"
                                stroke="currentColor"
                                strokeWidth="1.5"
                              />
                              <circle
                                cx="9"
                                cy="4"
                                r="1.7"
                                stroke="currentColor"
                                strokeWidth="1.3"
                              />
                              <circle
                                cx="9"
                                cy="14"
                                r="1.7"
                                stroke="currentColor"
                                strokeWidth="1.3"
                              />
                              <circle
                                cx="4"
                                cy="9"
                                r="1.7"
                                stroke="currentColor"
                                strokeWidth="1.3"
                              />
                              <circle
                                cx="14"
                                cy="9"
                                r="1.7"
                                stroke="currentColor"
                                strokeWidth="1.3"
                              />
                            </svg>
                          </span>
                          <span className="hf-sidebar-label">{g.name}</span>
                        </span>
                        <span
                          title={
                            g.missionProgress?.missing_summary_pt ||
                            `${gValidatedCount}/${g.flowers.length} stages validated`
                          }
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "1px 6px",
                            borderRadius: 999,
                            background:
                              gPct >= 100
                                ? "rgba(0, 122, 83, 0.14)"
                                : gPct > 0
                                ? "rgba(245, 184, 46, 0.18)"
                                : "rgba(100, 116, 139, 0.14)",
                            color:
                              gPct >= 100
                                ? "#005A3C"
                                : gPct > 0
                                ? "#B45309"
                                : "#475569",
                            flexShrink: 0,
                          }}
                        >
                          {gPct}%
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "gardens" && route.sub === "new"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => navigate({ macro: "gardens", sub: "new" })}
                    style={{ opacity: 0.85 }}
                  >
                    <span
                      className="hf-sidebar-icon"
                      aria-hidden="true"
                      style={{ fontWeight: 700, fontSize: 15 }}
                    >
                      +
                    </span>
                    <span className="hf-sidebar-label">New Garden</span>
                  </button>
                </div>
              </div>

              {/* ============================================================
                  PROTOCOL & LEARNING (LOCAL MCP LAB)
                  ============================================================ */}
              <div style={{ marginTop: 10 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--ink3)",
                  }}
                >
                  <span>Protocol</span>
                </div>
                <button
                  type="button"
                  className={`hf-sidebar-link ${
                    route.macro === "mcp" ? "is-active" : ""
                  }`}
                  onClick={() => navigate({ macro: "mcp", sub: "workbench" })}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 2v6" />
                        <path d="M8 6h8" />
                        <rect x="6" y="8" width="12" height="8" rx="3" />
                        <path d="M9 16v4" />
                        <path d="M15 16v4" />
                      </svg>
                    </span>
                    <span className="hf-sidebar-label">MCP Lab</span>
                  </span>
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: "rgba(0, 122, 83, 0.14)",
                      color: "#005A3C",
                    }}
                  >
                    stdio
                  </span>
                </button>
              </div>
            </nav>

            <div className="hf-sidebar-bottom">
              <button
                type="button"
                className="hf-sidebar-link"
                title="System Diagnostics & Pre-flight"
                onClick={() => {
                  setPreflightTriggerReason(null);
                  setShowPreflightModal(true);
                }}
                style={{ position: "relative" }}
              >
                <span className="hf-sidebar-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                  </svg>
                </span>
                <span className="hf-sidebar-label">Diagnostics</span>
                {preflightStatusBadge && (
                  <span
                    title={
                      preflightStatusBadge === "ok"
                        ? "System 100% Healthy"
                        : preflightStatusBadge === "warning"
                        ? "Warnings Detected (e.g. Docker inactive)"
                        : "Critical Errors Detected"
                    }
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      backgroundColor:
                        preflightStatusBadge === "ok"
                          ? "#10B981"
                          : preflightStatusBadge === "warning"
                          ? "#F59E0B"
                          : "#EF4444",
                      marginLeft: "auto",
                      boxShadow:
                        preflightStatusBadge === "warning"
                          ? "0 0 6px rgba(245, 158, 11, 0.6)"
                          : undefined,
                    }}
                  />
                )}
              </button>

              {/* SYSTEM UPDATES BUTTON (DIRECTLY BELOW DIAGNOSTICS) */}
              <SidebarUpdatesButton
                onOpenWhatsNew={() => setShowWhatsNewModal(true)}
              />

              <button
                type="button"
                className={`hf-sidebar-link ${
                  route.macro === "settings" ? "is-active" : ""
                }`}
                onClick={() => navigate({ macro: "settings", sub: "onboarding" })}
              >
                <span className="hf-sidebar-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                    <circle
                      cx="9"
                      cy="9"
                      r="2.4"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M9 2.2V4M9 14V15.8M2.2 9H4M14 9H15.8M4.2 4.2L5.5 5.5M12.5 12.5L13.8 13.8M13.8 4.2L12.5 5.5M5.5 12.5L4.2 13.8"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <span className="hf-sidebar-label">Settings</span>
              </button>
            </div>
          </div>
        </aside>

        {/* ==================================================================
            MAIN WORKSPACE STAGE
            ================================================================== */}
        <main className="hf-stage">
          {/* ================================================================
              MCP LAB (LOCAL STDIO MCP SERVER LEARNING STUDIO)
              ================================================================ */}
          {route.macro === "mcp" && (
            <McpLabView
              activeTab={route.sub}
              onTabChange={(tab) => navigate({ macro: "mcp", sub: tab })}
              appVersion={appVersion}
              knownGardens={
                (snapshot.gardens && snapshot.gardens.length > 0
                  ? snapshot.gardens.map((g) => ({
                      garden_id: g.garden_id,
                      garden_target_id: g.garden_target_id,
                      name: g.name,
                    }))
                  : gardens.map((g) => ({
                      garden_id: g.id,
                      garden_target_id: g.id,
                      name: g.name,
                    })))
              }
            />
          )}

          {/* ================================================================
              SETTINGS SCREEN (HYPERFRAMES SHELL + 2-STEP GLOBAL TOOL SETUP)
              ================================================================ */}
          {route.macro === "settings" && (
            <HiveSettingsView
              initialTab={route.sub}
              initialOnboardingStep={settingsOnboardingStep}
              onTabChange={(tab) => navigate({ macro: "settings", sub: tab })}
              disableEscapeClose={Boolean(profileModalBee || activeFooterModal)}
              onClose={() => navigate(lastWorkspaceRoute)}
              isZeroState={isZeroState}
              switchingColonyMode={switchingColonyMode}
              onResetToZeroState={handleResetToZero}
              onLoadDemoColony={handleResetToZero}
              appVersion={appVersion}
              gitSha={gitSha}
              moduleVersions={moduleVersions}
              onSettingsSaved={(saved) => {
                if (
                  saved.target_active_scouts === 3 ||
                  saved.target_active_scouts === 5 ||
                  saved.target_active_scouts === 8
                ) {
                  setNewGardenBeeCount(saved.target_active_scouts);
                }
              }}
              onOpenNewGardenSetup={() => {
                navigate({ macro: "gardens", sub: "new" });
              }}
            />
          )}

          {/* ================================================================
              GARDENS -> + NEW GARDEN (GARDEN SETUP, MISSION & TARGET HANDSHAKE)
              ================================================================ */}
          {route.macro === "gardens" && route.sub === "new" && (
            <>
              <div
                className="hf-screen-header"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div>
                  <h1 className="hf-display-title">New Garden</h1>
                  <div
                    style={{
                      fontSize: 13,
                      color: "var(--ink2)",
                      marginTop: 4,
                    }}
                  >
                    Configure a target WhatsApp channel (E.164) and mission for
                    your Garden.
                  </div>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCreateGarden(e)}
                className="hf-composer-card"
                style={{ maxWidth: 740 }}
              >
                {/* SECTION 1: GARDEN NAME & TARGET CHANNEL */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 14,
                  }}
                >
                  <div className="hf-field-group">
                    <label
                      className="hf-field-label"
                      htmlFor="garden-name-input"
                    >
                      Garden Name
                    </label>
                    <input
                      id="garden-name-input"
                      type="text"
                      className="hf-clean-input"
                      value={newGardenName}
                      onChange={(e) => setNewGardenName(e.target.value)}
                      placeholder="Lu do Magalu, Casas Bahia, Vivo Aura..."
                      required
                    />
                  </div>

                  <div className="hf-field-group">
                    <label
                      className="hf-field-label"
                      htmlFor="garden-access-input"
                    >
                      Target Channel
                    </label>
                    <input
                      id="garden-access-input"
                      type="text"
                      className="hf-clean-input"
                      value={newGardenAccess}
                      onChange={(e) => setNewGardenAccess(e.target.value)}
                      placeholder="E.164 WhatsApp number or channel"
                      required
                    />
                  </div>
                </div>

                {/* SECTION 2: SWARM MISSION & PLANTED FLOWERS */}
                <div className="hf-field-group">
                  <label className="hf-field-label">Swarm Mission</label>
                  <div className="hf-prompt-well" style={{ minHeight: 155 }}>
                    <textarea
                      className="hf-prompt-textarea"
                      style={{ minHeight: 95 }}
                      value={newGardenMission}
                      onChange={(e) => setNewGardenMission(e.target.value)}
                      placeholder="What should the Scouts map and audit in this Garden?"
                    />

                    {latestDrawing && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "6px 10px",
                          borderRadius: 8,
                          background: "rgba(60, 230, 172, 0.12)",
                          border: "1px solid rgba(60, 230, 172, 0.35)",
                          marginBottom: 8,
                        }}
                      >
                        <img
                          src={latestDrawing.dataUrl}
                          alt="Drawing preview"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 4,
                            border: "1px solid rgba(255, 255, 255, 0.2)",
                            background: "rgba(0,0,0,0.4)",
                            objectFit: "contain",
                          }}
                        />
                        <span style={{ fontSize: 12, color: "#3CE6AC", fontWeight: 500 }}>
                          Anotação visual Framey anexada ({latestDrawing.strokesCount} traços)
                        </span>
                        <button
                          type="button"
                          onClick={() => setLatestDrawing(null)}
                          style={{
                            marginLeft: "auto",
                            background: "none",
                            border: "none",
                            color: "rgba(255,255,255,0.6)",
                            cursor: "pointer",
                            fontSize: 12,
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    )}

                    <div className="hf-prompt-chips">
                      <div className="hf-chips-left">
                        <button
                          type="button"
                          className="hf-chip"
                          style={{ borderColor: "rgba(60, 230, 172, 0.4)", color: "#3CE6AC" }}
                          onClick={() => setShowDrawModal(true)}
                        >
                          🎨 Draw with Framey
                        </button>
                        <button
                          type="button"
                          className="hf-chip"
                          onClick={() =>
                            setNewGardenMission(
                              "Map all stages until purchase completion and verify saved bag items."
                            )
                          }
                        >
                          Checkout stages
                        </button>
                        <button
                          type="button"
                          className="hf-chip"
                          onClick={() =>
                            setNewGardenMission(
                              "Verify discount coupon eligibility rules and per-CPF limits."
                            )
                          }
                        >
                          Coupon rules
                        </button>
                        <button
                          type="button"
                          className="hf-chip"
                          onClick={() =>
                            setNewGardenMission(
                              "Test home delivery vs. in-store pickup options and post-order tracking."
                            )
                          }
                        >
                          Delivery options
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Preview of the 5 Journey Flowers generated for this Garden */}
                  <div
                    style={{
                      marginTop: 8,
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--line)",
                      background: "#FAF8F4",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "var(--ink3)",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      Planted Flowers
                    </span>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 6,
                      }}
                    >
                      {buildFlowersForNewGarden(
                        newGardenName || "Garden",
                        newGardenMission
                      ).map((fl) => (
                        <span
                          key={fl.id}
                          style={{
                            fontSize: 11.5,
                            fontWeight: 600,
                            padding: "3px 8px",
                            borderRadius: 999,
                            background: "#FFFFFF",
                            border: "1px solid var(--line)",
                            color: "var(--ink)",
                          }}
                        >
                          {fl.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* SECTION 3: ACTIVE SCOUTS & HANDSHAKE PROBE */}
                <div className="hf-seq-strip">
                  <div className="hf-seq-head">
                    <span className="hf-seq-title">Active Scouts</span>
                  </div>

                  <div className="hf-squad-row">
                    {([1, 3, 5, 8] as const).map((num) => (
                      <button
                        key={num}
                        type="button"
                        className={`hf-seq-tile ${
                          newGardenBeeCount === num ? "is-filled" : ""
                        }`}
                        onClick={() => setNewGardenBeeCount(num)}
                      >
                        <strong>{num === 1 ? "1 scout" : `${num} scouts`}</strong>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Inline Pre-Flight Target Handshake Probe */}
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: 12,
                    border: "1px solid var(--line)",
                    background: "#FAF8F4",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 12,
                    }}
                  >
                    <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: "var(--ink)",
                        }}
                      >
                        Handshake Probe
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: "var(--ink2)",
                          lineHeight: 1.38,
                          marginTop: 2,
                        }}
                      >
                        Send an opening message to verify this Garden&apos;s
                        target channel responds before launching the full squad.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="hf-btn-secondary"
                      disabled={runningGardenProbe}
                      onClick={() =>
                        void handleRunGardenHandshakeProbe(newGardenAccess)
                      }
                    >
                      {runningGardenProbe
                        ? "Probing Target..."
                        : "Test Target Handshake"}
                    </button>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "140px 1fr",
                      gap: 8,
                    }}
                  >
                    <select
                      className="hf-clean-input"
                      style={{ height: 36, fontSize: 12 }}
                      value={gardenProbeScoutId}
                      onChange={(e) => setGardenProbeScoutId(e.target.value)}
                    >
                      {colonyBees.length === 0 ? (
                        <option value="Scout-001">Scout-001</option>
                      ) : (
                        colonyBees.map((b) => (
                          <option key={b.id} value={b.name}>
                            {SCOUT_DISPLAY_ALIASES[b.name] ?? b.name}
                          </option>
                        ))
                      )}
                    </select>
                    <input
                      type="text"
                      className="hf-clean-input"
                      style={{ height: 36, fontSize: 12 }}
                      value={gardenProbeMessage}
                      onChange={(e) => setGardenProbeMessage(e.target.value)}
                      placeholder="PT-BR opening probe message..."
                    />
                  </div>

                  {gardenProbeProgressPct !== null && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        padding: "6px 10px",
                        borderRadius: 8,
                        background: "#FFFFFF",
                        border: "1px solid var(--line)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: 11,
                          fontWeight: 700,
                          color: "var(--ink2)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        <span>
                          {gardenProbeProgressPct >= 100
                            ? "Handshake Verified (3/3)"
                            : gardenProbeProgressPct >= 66
                            ? "Step 3/3 · Verifying Target Reply..."
                            : gardenProbeProgressPct >= 36
                            ? "Step 2/3 · WAHA Transport Dispatch..."
                            : "Step 1/3 · Opening Channel Route..."}
                        </span>
                        <span>{gardenProbeProgressPct}%</span>
                      </div>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 999,
                          background: "rgba(24, 24, 27, 0.08)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${gardenProbeProgressPct}%`,
                            background:
                              gardenProbeProgressPct >= 100
                                ? "linear-gradient(90deg, #10b981 0%, #34d399 100%)"
                                : "linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)",
                            transition: "width 140ms ease-out",
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {gardenProbeResult && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        background: "#FFFFFF",
                        border: "1px solid rgba(0, 122, 83, 0.28)",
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
                          gap: 8,
                        }}
                      >
                        <span
                          className="hf-badge ok"
                          style={{ fontSize: 10.5, padding: "2px 7px" }}
                        >
                          Handshake Verified · {gardenProbeResult.rtt_ms}ms
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            color: "var(--ink3)",
                            fontFamily: "var(--font-mono)",
                          }}
                        >
                          {gardenProbeResult.scout_id} →{" "}
                          {gardenProbeResult.target_number}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink)" }}>
                        <strong>Reply:</strong>{" "}
                        {gardenProbeResult.inbound_reply}
                      </div>
                      {gardenProbeResult.trace_url && (
                        <div style={{ marginTop: 2 }}>
                          <a
                            href={gardenProbeResult.trace_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) =>
                              handleLangfuseLinkClick(
                                e,
                                gardenProbeResult.trace_url
                              )
                            }
                            style={{
                              fontSize: 11,
                              color: "#007A53",
                              fontWeight: 600,
                              textDecoration: "underline",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            Ver rastro no Langfuse ↗
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="hf-cta-btn"
                  disabled={creatingGarden}
                >
                  {creatingGarden
                    ? "Planting Garden..."
                    : "Create & Launch Garden"}
                </button>
              </form>
            </>
          )}

          {/* ================================================================
              GARDENS -> SELECTED GARDEN (PIXEL ART CANVAS + FIELD JOURNAL)
              ================================================================ */}
          {route.macro === "gardens" && route.sub !== "new" && (
            <>
              <div
                className="hf-screen-header"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div
                  style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}
                >
                  <h1 className="hf-display-title">{activeGarden.name}</h1>
                  <span
                    style={{
                      fontSize: 13,
                      color: "var(--ink2)",
                      fontWeight: 500,
                    }}
                  >
                    {activeGarden.accessChannel}
                  </span>
                  <span
                    className="hf-badge"
                    style={{ fontSize: 11, padding: "2px 8px" }}
                  >
                    {activeGardenBees.length} Active / {activeGarden.beeCount}{" "}
                    Slots
                  </span>
                  {(() => {
                    const probingCount = activeGarden.flowers.filter(
                      (f) => f.status === "sondando"
                    ).length;
                    const pct =
                      activeGarden.missionProgress?.completion_pct ??
                      Math.round(
                        ((validatedFlowersCount + 0.5 * probingCount) /
                          Math.max(1, activeGarden.flowers.length)) *
                          100
                      );
                    const missingSummary =
                      activeGarden.missionProgress?.missing_summary_pt ||
                      (validatedFlowersCount >= activeGarden.flowers.length
                        ? "Mission 100% completed (5/5 stages validated)."
                        : `${validatedFlowersCount}/${activeGarden.flowers.length} stages validated${
                            probingCount > 0 ? ` · ${probingCount} probing` : ""
                          }`);
                    return (
                      <span
                        data-testid="garden-mission-progress-badge"
                        title={missingSummary}
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 9px",
                          borderRadius: 999,
                          background:
                            pct >= 100
                              ? "rgba(0, 122, 83, 0.14)"
                              : pct > 0
                              ? "rgba(245, 184, 46, 0.18)"
                              : "rgba(100, 116, 139, 0.14)",
                          color:
                            pct >= 100
                              ? "#005A3C"
                              : pct > 0
                              ? "#B45309"
                              : "#475569",
                        }}
                      >
                        Mission {pct}% ({validatedFlowersCount}/
                        {activeGarden.flowers.length} Stages)
                      </span>
                    );
                  })()}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="hf-btn-secondary"
                    onClick={() => {
                      if (!showActiveGardenSetup) {
                        setEditGardenName(activeGarden.name);
                        setEditGardenAccess(activeGarden.accessChannel);
                        setEditGardenMission(activeGarden.mission);
                        setEditGardenBeeCount(activeGarden.beeCount);
                      }
                      setShowActiveGardenSetup((prev) => !prev);
                    }}
                  >
                    {showActiveGardenSetup
                      ? "Close Garden Setup"
                      : "Garden Setup"}
                  </button>
                </div>
              </div>

              {/* INLINE GARDEN SETUP & TARGET HANDSHAKE DRAWER FOR THIS GARDEN */}
              {showActiveGardenSetup && (
                <form
                  onSubmit={handleSaveActiveGardenSetup}
                  className="hf-composer-card"
                  style={{
                    maxWidth: "100%",
                    marginBottom: 16,
                    padding: "16px 18px",
                    gap: 14,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 12,
                    }}
                  >
                    <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          color: "var(--ink)",
                        }}
                      >
                        Garden Setup — {activeGarden.name}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink2)" }}>
                        Per-Garden target channel, mission prompt, squad size,
                        and pre-flight target handshake probe.
                      </div>
                    </div>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      {gardenSetupSavedNotice && (
                        <span className="hf-badge ok">Garden Updated</span>
                      )}
                      <button
                        type="button"
                        className="hf-btn-secondary"
                        onClick={() => {
                          setSettingsOnboardingStep(2);
                          navigate({ macro: "settings", sub: "onboarding" });
                        }}
                      >
                        Scout QR Fleet →
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr auto",
                      gap: 12,
                      alignItems: "end",
                    }}
                  >
                    <div className="hf-field-group">
                      <label className="hf-field-label">Garden Name</label>
                      <input
                        type="text"
                        className="hf-clean-input"
                        value={editGardenName}
                        onChange={(e) => setEditGardenName(e.target.value)}
                      />
                    </div>
                    <div className="hf-field-group">
                      <label className="hf-field-label">Target Channel</label>
                      <input
                        type="text"
                        className="hf-clean-input"
                        value={editGardenAccess}
                        onChange={(e) => setEditGardenAccess(e.target.value)}
                        placeholder="E.164 WhatsApp number or channel"
                      />
                    </div>
                    <div className="hf-field-group">
                      <label className="hf-field-label">Active Scouts</label>
                      <div style={{ display: "flex", gap: 6 }}>
                        {([1, 3, 5, 8] as const).map((num) => (
                          <button
                            key={num}
                            type="button"
                            className={`hf-seq-tile ${
                              editGardenBeeCount === num ? "is-filled" : ""
                            }`}
                            style={{ padding: "8px 12px" }}
                            onClick={() => setEditGardenBeeCount(num)}
                          >
                            <strong>{num}</strong>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="hf-field-group">
                    <label className="hf-field-label">Swarm Mission</label>
                    <textarea
                      className="hf-clean-input"
                      style={{
                        minHeight: 68,
                        padding: "9px 12px",
                        resize: "vertical",
                      }}
                      value={editGardenMission}
                      onChange={(e) => setEditGardenMission(e.target.value)}
                    />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 10,
                      paddingTop: 4,
                      borderTop: "1px solid var(--line)",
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
                      <button
                        type="button"
                        className="hf-btn-secondary"
                        disabled={runningGardenProbe}
                        onClick={() =>
                          void handleRunGardenHandshakeProbe(editGardenAccess)
                        }
                      >
                        {runningGardenProbe
                          ? "Probing Target..."
                          : "Test Target Handshake"}
                      </button>
                      {gardenProbeResult && (
                        <span
                          style={{
                            fontSize: 12,
                            color: "var(--accent-ink)",
                            fontWeight: 600,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          Verified · {gardenProbeResult.rtt_ms}ms:{" "}
                          {gardenProbeResult.inbound_reply.slice(0, 68)}...
                          {gardenProbeResult.trace_url && (
                            <a
                              href={gardenProbeResult.trace_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) =>
                                handleLangfuseLinkClick(
                                  e,
                                  gardenProbeResult.trace_url
                                )
                              }
                              style={{
                                color: "#007A53",
                                textDecoration: "underline",
                                fontSize: 11,
                              }}
                            >
                              Langfuse ↗
                            </a>
                          )}
                        </span>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="hf-btn-primary"
                    >
                      Save Garden Setup
                    </button>
                  </div>
                </form>
              )}

              <section className="hf-gallery-shell">
                <GardenInteractivePixelCanvas
                  mode="missao"
                  flowers={activeGarden.flowers}
                  bees={activeGardenBees}
                  selectedBeeId={selectedBee?.id ?? ""}
                  selectedFlowerId={selectedFlower.id}
                  onSelectBee={(beeId) => {
                    setSelectedBeeId(beeId);
                    const found = activeGardenBees.find((b) => b.id === beeId);
                    if (found) setSelectedFlowerId(found.flowerId);
                    openBeeProfile(beeId);
                  }}
                  onSelectFlower={(flowerId) => setSelectedFlowerId(flowerId)}
                />

                {/* COMPACT STAGE INSPECTOR & PROBE DISPATCH PANEL */}
                <div
                  className="hf-composer-card"
                  style={{
                    marginTop: 4,
                    padding: "14px 16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <BotanicalFlowerGlyph
                        size={18}
                        variant={selectedFlower.variant}
                        mapped={selectedFlower.status === "descoberto"}
                      />
                      <div>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 800,
                            color: "var(--ink)",
                          }}
                        >
                          {selectedFlower.name} · {selectedFlower.subtitle}
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--ink3)" }}>
                          {selectedFlower.summary}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <button
                        type="button"
                        className="hf-btn-secondary"
                        disabled={runningGardenProbe}
                        onClick={() =>
                          void handleRunGardenHandshakeProbe(
                            activeGarden.accessChannel
                          )
                        }
                      >
                        {runningGardenProbe
                          ? "Sondando Etapa..."
                          : "Sondar Etapa Agora"}
                      </button>
                      <button
                        type="button"
                        className="hf-btn-secondary"
                        onClick={() => {
                          setSettingsOnboardingStep(2);
                          navigate({ macro: "settings", sub: "onboarding" });
                        }}
                      >
                        Connect WhatsApp QR →
                      </button>
                    </div>
                  </div>

                  {(selectedFlower.promptSent || selectedFlower.agentQuote) && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 9,
                        background: "#FAF9F5",
                        border: "1px solid var(--line)",
                        fontSize: 12,
                        color: "var(--ink2)",
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 12,
                      }}
                    >
                      <div>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: "var(--ink3)",
                            textTransform: "uppercase",
                            display: "block",
                            marginBottom: 2,
                          }}
                        >
                          Prompt Enviado
                        </span>
                        <div>
                          {selectedFlower.promptSent ||
                            "Aguardando disparo da Scout nesta etapa."}
                        </div>
                      </div>
                      <div>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: "var(--ink3)",
                            textTransform: "uppercase",
                            display: "block",
                            marginBottom: 2,
                          }}
                        >
                          Resposta Capturada
                          {selectedFlower.rttMs
                            ? ` (${selectedFlower.rttMs}ms)`
                            : ""}
                        </span>
                        <div>{selectedFlower.agentQuote}</div>
                      </div>
                      {(() => {
                        const matchingTurn = validRecentTurns.find(
                          (t) =>
                            (selectedFlower.promptSent && t.prompt_sent === selectedFlower.promptSent) ||
                            (t.mission_id && t.mission_id.includes(selectedFlower.id))
                        );
                        const traceUrl = matchingTurn?.trace_url;
                        if (!traceUrl) return null;
                        return (
                          <div style={{ gridColumn: "1 / -1", paddingTop: 4 }}>
                            <a
                              href={traceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => handleLangfuseLinkClick(e, traceUrl)}
                              style={{
                                fontSize: 11,
                                color: "#007A53",
                                fontWeight: 600,
                                textDecoration: "underline",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              Ver rastro no Langfuse ↗
                            </a>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* SCOUT LANGGRAPH BLUEPRINT & DETERMINISTIC HARNESS */}
                <ScoutLangGraphBlueprint
                  gardenId={activeGarden.id}
                  gardenName={activeGarden.name}
                  accessChannel={activeGarden.accessChannel}
                  flowers={activeGarden.flowers}
                  bees={activeGardenBees}
                  colonyBees={colonyBees}
                  recentTurns={validRecentTurns}
                  selectedBeeId={selectedBeeId ?? selectedBee?.id ?? null}
                  onSelectBee={(beeId) => setSelectedBeeId(beeId)}
                  onSelectFlower={(flowerId) => setSelectedFlowerId(flowerId)}
                />

                {/* FIELD JOURNAL */}
                <div
                  className="hf-composer-card"
                  style={{ marginTop: 4, gap: 12 }}
                >
                  <div className="hf-card-section-header">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        width: "100%",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <BotanicalFlowerGlyph
                          size={18}
                          variant="search"
                          mapped
                        />
                        <span className="hf-section-title">Field Journal</span>
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background:
                            activeGardenBees.length > 0 || validatedFlowersCount > 0
                              ? "rgba(0, 122, 83, 0.12)"
                              : "rgba(100, 116, 139, 0.14)",
                          color:
                            activeGardenBees.length > 0 || validatedFlowersCount > 0
                              ? "#005A3C"
                              : "#475569",
                        }}
                      >
                        {activeGardenBees.length === 0 && validatedFlowersCount === 0
                          ? "0 Active Scouts · 5 Flowers Unmapped"
                          : `${activeGardenBees.length} Active Scout${
                              activeGardenBees.length === 1 ? "" : "s"
                            } · ${validatedFlowersCount}/${
                              activeGarden.flowers.length
                            } Theses Validated`}
                      </span>
                    </div>
                  </div>

                  {activeGardenBees.length === 0 && validatedFlowersCount === 0 ? (
                    <div
                      style={{
                        padding: "16px 18px",
                        borderRadius: 10,
                        border: "1px dashed rgba(25, 25, 24, 0.18)",
                        background: "#FAF9F5",
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          {activeGarden.name} — 5 Journey Stages Planted, Waiting
                          for First Scout Turn
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: "var(--ink2)",
                            marginTop: 4,
                            lineHeight: 1.45,
                          }}
                        >
                          <strong>Where you are now:</strong> The 5 stage
                          flowers are planted in the meadow above as unmapped
                          hypotheses (<code>[ ? ]</code>).{" "}
                          <strong>Where this goes:</strong> Once you connect a
                          WhatsApp Scout or run a handshake probe, each stage
                          records real WhatsApp prompts, inbound replies, and
                          diagnostic evidence here.
                        </div>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(175px, 1fr))",
                          gap: 8,
                        }}
                      >
                        {activeGarden.flowers.map((fl) => (
                          <div
                            key={fl.id}
                            onClick={() => setSelectedFlowerId(fl.id)}
                            style={{
                              padding: "9px 11px",
                              borderRadius: 8,
                              background:
                                selectedFlower.id === fl.id
                                  ? "rgba(0, 122, 83, 0.07)"
                                  : "#FFFFFF",
                              border:
                                selectedFlower.id === fl.id
                                  ? "1px solid rgba(0, 122, 83, 0.35)"
                                  : "1px solid var(--line)",
                              cursor: "pointer",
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
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: "var(--ink)",
                                }}
                              >
                                {fl.name}
                              </span>
                              <span
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 700,
                                  padding: "1px 6px",
                                  borderRadius: 999,
                                  background: "rgba(245, 184, 46, 0.2)",
                                  color: "#92400E",
                                }}
                              >
                                AWAITING SCOUT
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: "var(--ink3)",
                                marginTop: 4,
                                lineHeight: 1.35,
                              }}
                            >
                              {fl.summary}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSettingsOnboardingStep(2);
                            navigate({ macro: "settings", sub: "onboarding" });
                          }}
                          style={{
                            padding: "6px 12px",
                            borderRadius: 8,
                            border: "1px solid rgba(180, 83, 9, 0.35)",
                            background: "rgba(245, 184, 46, 0.2)",
                            color: "#92400E",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Connect Scout QR
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowActiveGardenSetup(true)}
                          style={{
                            padding: "6px 12px",
                            borderRadius: 8,
                            border: "1px solid rgba(0, 122, 83, 0.28)",
                            background: "rgba(0, 122, 83, 0.09)",
                            color: "#005A3C",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Configure &amp; Probe Target Channel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        overflowX: "auto",
                      }}
                    >
                      {activeGarden.flowers.map((fl, stageIdx) => {
                        const bee =
                          (fl.assignedScout
                            ? activeGardenBees.find(
                                (b) =>
                                  b.id === fl.assignedScout ||
                                  b.name === fl.assignedScout ||
                                  b.id === `bee-${fl.assignedScout?.toLowerCase()}`
                              )
                            : undefined) ??
                          activeGardenBees.find((b) => b.flowerId === fl.id) ??
                          activeGardenBees[stageIdx % Math.max(1, activeGardenBees.length)] ??
                          selectedBee ??
                          colonyBees[0];
                        const orderedTurns = [...validRecentTurns].reverse();
                        const stageTurn = orderedTurns[stageIdx];
                        const isMapped = fl.status === "descoberto";
                        const isProbing12 =
                          fl.status === "sondando" ||
                          (fl.evidenceCount ?? 0) >= 1;
                        const isCurrentFocus =
                          bee?.flowerId === fl.id || selectedFlower.id === fl.id;
                        const missionBadge =
                          fl.resolutionState === "RESOLVED_BOUNDARY_2_2"
                            ? "BOUNDARY ✓"
                            : isMapped
                            ? "VALIDATED ✓"
                            : isProbing12
                            ? "PROBING"
                            : isCurrentFocus
                            ? "ACTIVE PROBE"
                            : "PENDING THESIS";
                        const cleanQuote = fl.agentQuote.replace(/^[“"]|[”"]$/g, "");
                        const collectedSummary =
                          fl.summary.startsWith("[VALIDATED")
                            ? fl.summary
                            : isMapped && fl.promptSent
                            ? `Prompt: "${fl.promptSent}" → Reply: "${cleanQuote}"${fl.rttMs ? ` (${fl.rttMs}ms)` : ""}`
                            : isMapped && stageTurn?.response_received
                            ? `Prompt: "${stageTurn.prompt_sent}" → Reply: "${stageTurn.response_received}" (${stageTurn.timestamp.slice(11, 19)})`
                            : fl.summary;
                        return (
                          <div
                            key={fl.id}
                            onClick={() => {
                              if (bee) {
                                setSelectedBeeId(bee.id);
                              }
                              setSelectedFlowerId(fl.id);
                              if (bee) {
                                openBeeProfile(bee.id);
                              }
                            }}
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "175px 140px 130px minmax(220px, 1fr)",
                              minWidth: 640,
                              alignItems: "center",
                              gap: 12,
                              padding: "11px 14px",
                              borderRadius: 10,
                              background:
                                fl.id === selectedFlower.id
                                  ? "rgba(0, 122, 83, 0.06)"
                                  : "#FAF9F5",
                              border:
                                fl.id === selectedFlower.id
                                  ? "1.5px solid rgba(0, 122, 83, 0.35)"
                                  : "1px solid var(--line)",
                              fontSize: 12.5,
                              cursor: "pointer",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                fontWeight: 700,
                                color: "var(--ink)",
                                minWidth: 0,
                              }}
                            >
                              {bee && (
                                <ScoutBeeGlyph
                                  size={22}
                                  state={bee.state}
                                  jitter={bee.jitter}
                                  mood="focused"
                                  carryingPollen={isMapped || bee.carryingPollen}
                                />
                              )}
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    overflowWrap: "anywhere",
                                    wordBreak: "break-word",
                                  }}
                                >
                                  {SCOUT_DISPLAY_ALIASES[bee?.name ?? "Scout-001"] ??
                                    (bee?.name ?? "Scout-001")}
                                </div>
                                <div
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 500,
                                    color: "var(--ink3)",
                                    overflowWrap: "anywhere",
                                    wordBreak: "break-word",
                                  }}
                                >
                                  {bee?.role ?? "Catalog"}
                                </div>
                              </div>
                            </div>

                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  color: "var(--ink)",
                                  overflowWrap: "anywhere",
                                  wordBreak: "break-word",
                                }}
                              >
                                {fl.name}
                              </div>
                              <div
                                style={{
                                  fontSize: 10.5,
                                  color: "var(--ink3)",
                                  overflowWrap: "anywhere",
                                  wordBreak: "break-word",
                                }}
                              >
                                {fl.subtitle}
                              </div>
                            </div>

                            <div style={{ minWidth: 0 }}>
                              <span
                                style={{
                                  display: "inline-block",
                                  maxWidth: "100%",
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: "3px 8px",
                                  borderRadius: 999,
                                  overflowWrap: "anywhere",
                                  wordBreak: "break-word",
                                  background: isMapped
                                    ? "rgba(0, 122, 83, 0.14)"
                                    : isCurrentFocus
                                    ? "rgba(37, 99, 235, 0.12)"
                                    : "rgba(245, 184, 46, 0.18)",
                                  color: isMapped
                                    ? "#005A3C"
                                    : isCurrentFocus
                                    ? "#1D4ED8"
                                    : "#B45309",
                                }}
                              >
                                {missionBadge}
                              </span>
                            </div>

                            <div
                              style={{
                                color: "var(--ink2)",
                                lineHeight: 1.35,
                                minWidth: 0,
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                              }}
                            >
                              <div>{collectedSummary}</div>
                              {stageTurn?.trace_url && (
                                <div style={{ marginTop: 4 }}>
                                  <a
                                    href={stageTurn.trace_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleLangfuseLinkClick(
                                        e,
                                        stageTurn.trace_url
                                      );
                                    }}
                                    style={{
                                      fontSize: 11,
                                      color: "#007A53",
                                      fontWeight: 600,
                                      textDecoration: "underline",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 3,
                                    }}
                                  >
                                    Ver rastro no Langfuse ↗
                                  </a>
                                </div>
                              )}
                              {!isMapped &&
                                (fl.missingRequirement ||
                                  (fl.retryCount ?? 0) > 0 ||
                                  fl.blockerReason) && (
                                  <div
                                    style={{
                                      marginTop: 4,
                                      fontSize: 11,
                                      color: "#92400E",
                                      fontWeight: 600,
                                    }}
                                  >
                                    {fl.missingRequirement
                                      ? `Falta: ${fl.missingRequirement}`
                                      : ""}
                                    {(fl.retryCount ?? 0) > 0
                                      ? ` · Tentativas: ${fl.retryCount}`
                                      : ""}
                                    {fl.blockerReason
                                      ? ` · Bloqueio: ${fl.blockerReason}`
                                      : ""}
                                  </div>
                                )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* ================================================================
              IN-SHELL 404 FALLBACK CARD FOR UNKNOWN CLIENT ROUTES
              ================================================================ */}
          {route.macro === "not_found" && (
            <section
              className="hf-not-found-card"
              role="region"
              aria-labelledby="hf-not-found-title"
            >
              <div className="hf-not-found-eyebrow">404 · UNMAPPED GARDEN SECTOR</div>
              <h1 id="hf-not-found-title" className="hf-not-found-title">
                This path is outside the mapped Gardens
              </h1>
              <p className="hf-not-found-desc">
                No garden or settings category matches{" "}
                <code className="hf-not-found-path">{route.path}</code>.
              </p>
              <div className="hf-not-found-actions">
                <button
                  type="button"
                  className="hf-btn primary"
                  onClick={() => navigate({ macro: "gardens", sub: "sandbox" })}
                >
                  Return to Sandbox Garden
                </button>
              </div>
            </section>
          )}

          {/* ================================================================
              INSTITUTIONAL WORKSPACE FOOTER
              ================================================================ */}
          <footer className="hf-footer" role="contentinfo">
            <div className="hf-footer-inner">
              <span className="hf-footer-copy">
                © {new Date().getFullYear()} Agents Swarm · v{appVersion}
                {gitSha ? ` (${gitSha})` : ""}
              </span>
              <nav className="hf-footer-links" aria-label="Institutional and documentation links">
                <button
                  type="button"
                  className="hf-footer-link"
                  onClick={() => setActiveFooterModal("terms")}
                >
                  Terms of Use
                </button>
                <span className="hf-footer-sep" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  className="hf-footer-link"
                  onClick={() => setActiveFooterModal("privacy")}
                >
                  Privacy Policy
                </button>
                <span className="hf-footer-sep" aria-hidden="true">
                  ·
                </span>
                <a
                  href="https://github.com/hsnlabs-ai/agents-swarm#readme"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hf-footer-link"
                  title="Documentation & Architecture on GitHub"
                >
                  Documentation
                </a>
              </nav>
            </div>
          </footer>
        </main>
      </div>

      {/* INSTITUTIONAL FOOTER MODAL (TERMS / PRIVACY / DOCUMENTATION) */}
      {activeFooterModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hf-legal-modal-title"
          className="hf-legal-modal-backdrop"
          onClick={() => setActiveFooterModal(null)}
        >
          <div
            className="hf-legal-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hf-legal-modal-header">
              <div>
                <h2 id="hf-legal-modal-title" className="hf-legal-modal-title">
                  {FOOTER_MODAL_CONTENT[activeFooterModal].title}
                </h2>
                <p className="hf-legal-modal-subtitle">
                  {FOOTER_MODAL_CONTENT[activeFooterModal].subtitle}
                </p>
              </div>
              <button
                type="button"
                className="hf-legal-modal-close"
                aria-label="Close dialog"
                onClick={() => setActiveFooterModal(null)}
              >
                ✕
              </button>
            </div>
            <div className="hf-legal-modal-body">
              {FOOTER_MODAL_CONTENT[activeFooterModal].sections.map((sec) => (
                <div key={sec.heading} className="hf-legal-modal-section">
                  <h3 className="hf-legal-modal-heading">{sec.heading}</h3>
                  <p className="hf-legal-modal-text">{sec.body}</p>
                </div>
              ))}
            </div>
            <div className="hf-legal-modal-footer">
              {activeFooterModal === "documentation" && (
                <a
                  href="https://github.com/hsnlabs-ai/agents-swarm#readme"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hf-btn secondary"
                  style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                    <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/>
                  </svg>
                  View on GitHub ↗
                </a>
              )}
              <button
                type="button"
                className="hf-btn primary"
                onClick={() => setActiveFooterModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNIVERSAL SCOUT PROFILE MODAL */}
      {profileModalBee && (
        <ScoutProfileModal
          bee={profileModalBee}
          snapshot={snapshot}
          onClose={() => setProfileModalBeeId(null)}
          onTransitionState={async () => {}}
          onFetchProfile={fetchScoutProfile}
        />
      )}

      {/* SYSTEM PRE-FLIGHT DIAGNOSTICS MODAL */}
      <PreflightCheckModal
        isOpen={showPreflightModal}
        onClose={() => {
          setShowPreflightModal(false);
          setPreflightTriggerReason(null);
        }}
        triggerReason={preflightTriggerReason}
        onRefreshParent={checkPreflightStatus}
      />

      {/* WHAT'S NEW MODAL */}
      <WhatsNewModal
        isOpen={showWhatsNewModal}
        onClose={() => setShowWhatsNewModal(false)}
        onOpenDrawTool={() => setShowDrawModal(true)}
      />

      {/* DRAW WITH FRAMEY / AGENT MODAL */}
      <DrawWithAgentModal
        isOpen={showDrawModal}
        onClose={() => setShowDrawModal(false)}
        onSendDrawing={handleReceiveDrawing}
      />
    </div>
  );
};
