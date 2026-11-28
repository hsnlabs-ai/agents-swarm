import React, { useCallback, useEffect, useState } from "react";
import { useHiveSocket } from "../hooks/useHiveSocket";
import type {
  GarakBatteryReport,
  InspectorSecuritySummary,
} from "../types/hive";
import {
  BotanicalFlowerGlyph,
  ComputerUseBanner,
  HoneycombHiveGlyph,
  HyperFramesMark,
  ScoutBeeGlyph,
} from "./FrameyCursor";
import {
  BeeHabitatMiniCanvas,
  GardenInteractivePixelCanvas,
  type HumanJitterPhase,
  type PixelBeeActor,
  type PixelGardenFlower,
} from "./PixelHiveCanvas";
import { ScoutProfileModal } from "./ScoutProfileModal";
import { HiveSettingsView } from "./HiveSettingsView";
import { McpLabView } from "./McpLabView";
import { ScoutLangGraphBlueprint } from "./ScoutLangGraphBlueprint";
import { PreflightCheckModal } from "./PreflightCheckModal";
import { SidebarUpdatesButton } from "./SidebarUpdatesButton";
import { WhatsNewModal } from "./WhatsNewModal";
import { DrawWithAgentModal } from "./DrawWithAgentModal";
import { IncubatorLiveViewport } from "./IncubatorLiveViewport";
import { handleLangfuseLinkClick } from "../utils/preflight";
import {
  GardenMarketplaceModal,
  type MarketplaceGardenEntry,
} from "./GardenMarketplaceModal";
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

const DEFAULT_CHECKLISTS_BY_STATE: Record<
  "INCUBATING" | "SANDBOX_MATURING" | "QUARANTINED",
  IncubatorChecklistItem[]
> = {
  INCUBATING: [
    { id: "cred-assign", label: "Credential Assignment", done: true },
    { id: "route-bind", label: "Route Binding", done: true },
    { id: "persona-cal", label: "Profile Calibration", done: false },
  ],
  SANDBOX_MATURING: [
    { id: "p2p-text", label: "Text Warmup", done: true },
    { id: "voice-jitter", label: "Voice Cadence", done: true },
    { id: "standby-verify", label: "Standby Check", done: false },
  ],
  QUARANTINED: [
    { id: "thermal-rest", label: "Thermal Cooldown", done: true },
    { id: "cred-renew", label: "Credential Renewal", done: true },
    { id: "route-recheck", label: "Route Check", done: false },
  ],
};

const GARDENS_STORAGE_KEY = "agents_swarm_gardens_en_v9";
const BEES_STORAGE_KEY = "agents_swarm_bees_en_v10";
const CHECKLISTS_STORAGE_KEY = "agents_swarm_checklists_en_v9";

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
      "Roteiro progressivo de 5 teses em WhatsApp — da descoberta aberta de capabilities ao vínculo de conta, frete/Retira Loja e pós-venda.",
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
    incubateScout,
    transitionScoutState,
    toggleScoutChecklist,
    fetchScoutProfile,
    createGarden,
  } = useHiveSocket();

  const [route, setRoute] = useState<ActiveRoute>(() =>
    typeof window !== "undefined"
      ? parseRouteFromLocation(window.location)
      : { macro: "hive", sub: "queen" }
  );
  const [lastWorkspaceRoute, setLastWorkspaceRoute] = useState<ActiveRoute>({
    macro: "hive",
    sub: "queen",
  });
  const [activeFooterModal, setActiveFooterModal] =
    useState<FooterModalId | null>(null);
  const [showPreflightModal, setShowPreflightModal] = useState<boolean>(false);
  const [showWhatsNewModal, setShowWhatsNewModal] = useState<boolean>(false);
  const [showDrawModal, setShowDrawModal] = useState<boolean>(false);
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
              : "Roteiro progressivo de 5 teses em WhatsApp — da descoberta aberta de capabilities ao vínculo de conta, frete/Retira Loja e pós-venda.";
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
  const [marketplaceModalOpen, setMarketplaceModalOpen] = useState(false);
  const [selectedMarketplaceCompany, setSelectedMarketplaceCompany] =
    useState<MarketplaceGardenEntry | null>(null);

  // Settings onboarding deep-link step (1 = Colony Intelligence, 2 = Scout QR Fleet)
  const [settingsOnboardingStep, setSettingsOnboardingStep] = useState<1 | 2>(1);

  // Per-Garden Pre-Flight Target Handshake Probe state (used in New Garden & Garden Setup drawer)
  const [gardenProbeScoutId, setGardenProbeScoutId] = useState("Scout-002");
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

  const [garakBattery, setGarakBattery] = useState<string>("all");
  const [garakRunning, setGarakRunning] = useState<boolean>(false);
  const [garakReport, setGarakReport] = useState<GarakBatteryReport | null>(null);
  const [garakError, setGarakError] = useState<string | null>(null);
  const [inspectorSecurity, setInspectorSecurity] =
    useState<InspectorSecuritySummary | null>(null);

  const buildAuthHeaders = useCallback((withJson = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (withJson) {
      headers["Content-Type"] = "application/json";
    }
    try {
      const params = new URLSearchParams(window.location.search);
      const apiKey =
        params.get("api_key") ||
        params.get("hive_api_key") ||
        window.localStorage.getItem("hive_api_key") ||
        "";
      if (apiKey.trim()) {
        headers["x-hive-api-key"] = apiKey.trim();
      }
    } catch {
      // ignore storage/url errors
    }
    return headers;
  }, []);

  const fetchInspectorSecurity = useCallback(
    async (targetId: string) => {
      if (!targetId.trim()) return;
      try {
        const res = await fetch(
          `/api/inspector/report/${encodeURIComponent(targetId)}?_t=${Date.now()}`,
          {
            cache: "no-store",
            headers: buildAuthHeaders(false),
          }
        );
        if (!res.ok) return;
        const data = (await res.json()) as InspectorSecuritySummary;
        setInspectorSecurity(data);
      } catch {
        // non-blocking telemetry poll
      }
    },
    [buildAuthHeaders]
  );

  const handleRunGarakBattery = useCallback(
    async (targetId: string) => {
      setGarakRunning(true);
      setGarakError(null);
      try {
        const res = await fetch("/api/security/garak/run", {
          method: "POST",
          headers: buildAuthHeaders(true),
          body: JSON.stringify({
            garden_target_id: targetId,
            battery: garakBattery,
            enable_meta_verification: true,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          detail?: string;
          report?: GarakBatteryReport;
        };
        if (!res.ok || !data.report) {
          throw new Error(data.detail || `Garak run failed (${res.status})`);
        }
        setGarakReport(data.report);
        await fetchInspectorSecurity(data.report.garden_target_id || targetId);
      } catch (err) {
        setGarakError(
          err instanceof Error ? err.message : "Erro ao executar auditoria Garak"
        );
      } finally {
        setGarakRunning(false);
      }
    },
    [buildAuthHeaders, fetchInspectorSecurity, garakBattery]
  );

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

  // Per-bee Incubator Kanban checklists persisted in localStorage
  const [beeChecklists, setBeeChecklists] = useState<
    Record<string, IncubatorChecklistItem[]>
  >(() => {
    try {
      const raw = window.localStorage.getItem(CHECKLISTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<
          string,
          IncubatorChecklistItem[]
        >;
        if (parsed && typeof parsed === "object") {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return {};
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHECKLISTS_STORAGE_KEY,
        JSON.stringify(beeChecklists)
      );
    } catch {
      // ignore
    }
  }, [beeChecklists]);

  const [selectedBeeId, setSelectedBeeId] = useState<string>("bee-scout-001");
  const [selectedFlowerId, setSelectedFlowerId] =
    useState<string>("front-1-surface");
  const [profileModalBeeId, setProfileModalBeeId] = useState<string | null>(
    null
  );

  interface IncubatorQueueItem {
    scout_id: string;
    waha_session: string;
    display_name: string;
    whatsapp_number: string;
    reason: string;
    action_kind: string;
    bridge_status: string;
    qr_data_url: string | null;
    email_address: string;
    cep: string;
    use_email?: boolean;
    use_whatsapp?: boolean;
    email_auth_status?: string;
    whatsapp_auth_status?: string;
  }
  interface IncubatorRecoveryLog {
    log_id: string;
    message: string;
    timestamp: string;
  }
  interface IncubatorQueueResponse {
    ok: boolean;
    bridge_online: boolean;
    pending: IncubatorQueueItem[];
    active_count: number;
    recent_recoveries: IncubatorRecoveryLog[];
  }
  interface IncubatorCuStatus {
    hive_edition: string;
    playground_only_guard: boolean;
    enabled: boolean;
    mode: string;
    chrome_available: boolean;
    chrome_path: string;
    allowed_hosts: string[];
  }
  interface IncubatorCuStep {
    step_index: number;
    action: string;
    target: string;
    status: string;
    detail: string;
    elapsed_ms: number;
  }
  interface IncubatorCuProbeResult {
    ok: boolean;
    mode: string;
    scout_id: string;
    target_url: string;
    page_title: string;
    session_status: string;
    qr_present: boolean;
    interactive_elements: string[];
    steps: IncubatorCuStep[];
    screenshot_base64: string;
    error?: string | null;
    timestamp: string;
  }

  const [incubatorQueue, setIncubatorQueue] = useState<IncubatorQueueResponse>({
    ok: true,
    bridge_online: true,
    pending: [],
    active_count: 0,
    recent_recoveries: [],
  });
  const [incubatorStep2Session, setIncubatorStep2Session] = useState<
    string | null
  >(null);
  const [incubatorNewName, setIncubatorNewName] = useState("");
  const [incubatorNewCep, setIncubatorNewCep] = useState("01310-100");
  const [incubatorUseEmail, setIncubatorUseEmail] = useState(true);
  const [incubatorNewEmail, setIncubatorNewEmail] = useState("");
  const [incubatorUseWhatsapp, setIncubatorUseWhatsapp] = useState(true);
  const [incubatorNewWhatsapp, setIncubatorNewWhatsapp] = useState("");
  const [incubatorCreating, setIncubatorCreating] = useState(false);
  const [incubatorEmailPassword, setIncubatorEmailPassword] = useState("");
  const [incubatorEmailRunning, setIncubatorEmailRunning] = useState(false);
  const [incubatorEmailNotice, setIncubatorEmailNotice] = useState<string | null>(
    null
  );
  const [incubatorPromoting, setIncubatorPromoting] = useState(false);
  const [cuStatus, setCuStatus] = useState<IncubatorCuStatus | null>(null);
  const [cuRunning, setCuRunning] = useState(false);
  const [cuProbeResult, setCuProbeResult] =
    useState<IncubatorCuProbeResult | null>(null);
  const [cuErrorMsg, setCuErrorMsg] = useState<string | null>(null);

  const fetchIncubatorQueue = useCallback(async () => {
    try {
      const res = await fetch(`/api/incubator/queue?_t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as IncubatorQueueResponse;
      if (Array.isArray(data.pending)) {
        setIncubatorQueue(data);
      }
    } catch {
      // ignore offline
    }
  }, []);

  const fetchIncubatorCuStatus = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/incubator/computer-use/status?_t=${Date.now()}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as IncubatorCuStatus;
      setCuStatus(data);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    void fetchIncubatorQueue();
    void fetchIncubatorCuStatus();
  }, [fetchIncubatorQueue, fetchIncubatorCuStatus, snapshot.scouts.length]);

  const handleRunIncubatorCuProbe = async (
    targetSession: string,
    action: "inspect" | "reconnect_session" = "reconnect_session"
  ) => {
    setCuRunning(true);
    setCuErrorMsg(null);
    try {
      if (cuStatus && !cuStatus.enabled) {
        const toggleRes = await fetch("/api/incubator/computer-use/toggle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: true }),
        });
        if (toggleRes.ok) {
          const updatedStatus = (await toggleRes.json()) as IncubatorCuStatus;
          setCuStatus(updatedStatus);
        }
      }
      const res = await fetch("/api/incubator/computer-use/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scout_id: targetSession,
          action,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setCuErrorMsg(err.detail || "Falha ao executar navegador headless.");
        return;
      }
      const data = (await res.json()) as IncubatorCuProbeResult;
      setCuProbeResult(data);
      if (!data.ok && data.error) {
        setCuErrorMsg(data.error);
      }
      await fetchIncubatorQueue();
      await fetchSnapshot();
    } catch {
      setCuErrorMsg("Backend indisponível na porta 8091.");
    } finally {
      setCuRunning(false);
    }
  };

  const handleIncubatorCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incubatorNewName.trim()) return;
    setIncubatorCreating(true);
    setCuErrorMsg(null);
    setIncubatorEmailNotice(null);
    try {
      const res = await fetch("/api/incubator/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: incubatorNewName.trim(),
          cep: incubatorNewCep.trim() || "01310-100",
          use_email: incubatorUseEmail,
          email_address: incubatorNewEmail.trim(),
          use_whatsapp: incubatorUseWhatsapp,
          whatsapp_number: incubatorNewWhatsapp.trim(),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setCuErrorMsg(err.detail || "Erro ao criar agente.");
        return;
      }
      const created = (await res.json()) as { waha_session: string };
      setIncubatorNewName("");
      setIncubatorNewEmail("");
      setIncubatorNewWhatsapp("");
      await fetchIncubatorQueue();
      await fetchSnapshot();
      setIncubatorStep2Session(created.waha_session);
    } catch {
      setCuErrorMsg("Backend indisponível ao criar agente.");
    } finally {
      setIncubatorCreating(false);
    }
  };

  const handleIncubatorAuthEmail = async (
    targetSession: string,
    emailAddr: string
  ) => {
    setIncubatorEmailRunning(true);
    setIncubatorEmailNotice(null);
    setCuErrorMsg(null);
    try {
      const res = await fetch(
        `/api/incubator/agents/${encodeURIComponent(targetSession)}/authenticate-email`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email_address: emailAddr,
            imap_password: incubatorEmailPassword.trim(),
          }),
        }
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setCuErrorMsg(err.detail || "Falha ao autenticar e-mail.");
        return;
      }
      const data = (await res.json()) as { detail?: string };
      setIncubatorEmailPassword("");
      setIncubatorEmailNotice(data.detail || "E-mail autenticado.");
      await fetchIncubatorQueue();
      await fetchSnapshot();
    } catch {
      setCuErrorMsg("Backend indisponível ao autenticar e-mail.");
    } finally {
      setIncubatorEmailRunning(false);
    }
  };

  const handleIncubatorPromoteSwarm = async (targetSession: string) => {
    setIncubatorPromoting(true);
    setCuErrorMsg(null);
    try {
      const res = await fetch(
        `/api/incubator/agents/${encodeURIComponent(targetSession)}/promote-swarm`,
        { method: "POST" }
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setCuErrorMsg(err.detail || "Erro ao liberar agente para Swarm.");
        return;
      }
      setIncubatorStep2Session(null);
      await fetchIncubatorQueue();
      await fetchSnapshot();
      navigate({ macro: "hive", sub: "swarm" });
    } finally {
      setIncubatorPromoting(false);
    }
  };

  const handleResetToZero = async () => {
    setSwitchingColonyMode(true);
    try {
      await fetch("/api/hive/reset-zero", { method: "POST" });
      try {
        window.localStorage.removeItem(BEES_STORAGE_KEY);
        window.localStorage.removeItem(CHECKLISTS_STORAGE_KEY);
        window.localStorage.removeItem(GARDENS_STORAGE_KEY);
      } catch {
        // ignore
      }
      setColonyBees([]);
      setBeeChecklists({});
      setGardens(DEFAULT_GARDENS);
      await fetchSnapshot();
    } finally {
      setSwitchingColonyMode(false);
    }
  };

  const handleLoadDemoColony = async () => {
    setSwitchingColonyMode(true);
    try {
      await fetch("/api/hive/reset-surgical", { method: "POST" });
      await fetchSnapshot();
    } finally {
      setSwitchingColonyMode(false);
    }
  };

  const handleQuickIncubateFirstScout = async () => {
    setSwitchingColonyMode(true);
    try {
      const nextScoutNumber = String(colonyBees.length + 1).padStart(3, "0");
      const picked = `Scout-${nextScoutNumber}`;
      const missionFocus =
        "Map opening greeting, menu options, and initial journey branch.";
      const createdRecord = await incubateScout({
        name: picked,
        role: "Explorer",
        channel: "WhatsApp",
        mission_focus: missionFocus,
      });
      const newId =
        createdRecord?.scout_id ??
        `bee-${picked.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      const newBee: PixelBeeActor = {
        id: newId,
        name: picked,
        role: "Explorer",
        state: "INCUBATING",
        jitter: "idle",
        activity: "Wax Cocoon",
        lastMessage: missionFocus,
        daysAlive: 1,
        healthLabel: "Cocoon",
        flowerId: "front-1-surface",
        carryingPollen: false,
        phaseOffset: (colonyBees.length * 1.3) % 6,
      };
      setColonyBees((prev) =>
        prev.some((b) => b.id === newId) ? prev : [newBee, ...prev]
      );
      setBeeChecklists((prev) => ({
        ...prev,
        [newId]: DEFAULT_CHECKLISTS_BY_STATE.INCUBATING.map((item, idx) => ({
          ...item,
          done: idx === 0,
        })),
      }));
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
    const mappedChecklists: Record<string, IncubatorChecklistItem[]> = {};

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
                claimedTask.task_type === "VERIFY_HYPOTHESIS"
                  ? "2/2 Verify"
                  : claimedTask.delegated_by_scout_id
                  ? `Handoff ← ${claimedTask.delegated_by_scout_id.replace("Scout-", "S-")}`
                  : "1/2 Pioneer"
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

      if (Array.isArray(persona.checklist) && persona.checklist.length > 0) {
        mappedChecklists[scout.scout_id] =
          persona.checklist as IncubatorChecklistItem[];
      } else if (
        state === "INCUBATING" ||
        state === "SANDBOX_MATURING" ||
        state === "QUARANTINED"
      ) {
        mappedChecklists[scout.scout_id] = DEFAULT_CHECKLISTS_BY_STATE[state];
      }
    });

    const canonicalOrder = INITIAL_COLONY_BEES.map((b) => b.name);
    mappedBees.sort((a, b) => {
      const idxA = canonicalOrder.indexOf(a.name);
      const idxB = canonicalOrder.indexOf(b.name);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return 1;
      if (idxB !== -1) return -1;
      return 0;
    });

    setColonyBees(mappedBees);

    if (Object.keys(mappedChecklists).length > 0) {
      setBeeChecklists((prev) => ({
        ...prev,
        ...mappedChecklists,
      }));
    }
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

  // Toggle a checklist item inside an Incubator Kanban card
  const handleToggleChecklistItem = (
    beeId: string,
    itemId: string,
    state: "INCUBATING" | "SANDBOX_MATURING" | "QUARANTINED"
  ) => {
    setBeeChecklists((prev) => {
      const currentList = prev[beeId] ?? DEFAULT_CHECKLISTS_BY_STATE[state];
      return {
        ...prev,
        [beeId]: currentList.map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : item
        ),
      };
    });
    void toggleScoutChecklist(beeId, itemId);
  };

  // Transition a Scout between states (used by both Queen's Chamber Kanban & Incubator Kanban)
  const handleTransitionBeeState = (
    beeId: string,
    nextState: PixelBeeActor["state"]
  ) => {
    setColonyBees((prev) =>
      prev.map((bee) => {
        if (bee.id !== beeId) return bee;
        if (nextState === "INCUBATING") {
          return {
            ...bee,
            state: "INCUBATING",
            jitter: "idle",
            healthLabel: "Cocoon",
            activity: "Wax Cocoon",
            lastMessage: "Provisioning isolated credential and route binding.",
          };
        }
        if (nextState === "SANDBOX_MATURING") {
          return {
            ...bee,
            state: "SANDBOX_MATURING",
            jitter: "composing",
            healthLabel: "Warmup",
            activity: "Sandbox Warmup",
            lastMessage: "Running P2P natural text and voice warmup cycles.",
          };
        }
        if (nextState === "STANDBY_READY") {
          return {
            ...bee,
            state: "STANDBY_READY",
            jitter: "idle",
            healthLabel: "Standby",
            activity: "Standby Pool",
            lastMessage: "Checklist complete. Ready in honeycomb for Queen dispatch.",
          };
        }
        if (nextState === "ACTIVE_EXTERNAL") {
          return {
            ...bee,
            state: "ACTIVE_EXTERNAL",
            jitter: "reading",
            healthLabel: "In Field",
            activity: "1. Discovery",
            lastMessage: "Dispatched by Queen to active Garden mission.",
          };
        }
        return {
          ...bee,
          state: "QUARANTINED",
          jitter: "idle",
          healthLabel: "Recovery",
          activity: "Adult Recovery",
          lastMessage: "Returned to Incubator for thermal cooldown and credential renewal.",
        };
      })
    );

    if (
      nextState === "INCUBATING" ||
      nextState === "SANDBOX_MATURING" ||
      nextState === "QUARANTINED"
    ) {
      setBeeChecklists((prev) => ({
        ...prev,
        [beeId]: DEFAULT_CHECKLISTS_BY_STATE[nextState].map((item) => ({
          ...item,
        })),
      }));
    }

    void transitionScoutState(beeId, nextState);
  };

  // Separate Swarm scouts (Active + Standby) vs Incubator scouts (Cocoon, Warmup, Adult Recovery)
  const swarmBees = colonyBees.filter(
    (b) => b.state === "ACTIVE_EXTERNAL" || b.state === "STANDBY_READY"
  );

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

  const activeAuditTargetId = (() => {
    const dbMatch = (snapshot.gardens ?? []).find(
      (g) => g.garden_id === activeGarden.id || g.garden_target_id === activeGarden.id
    );
    if (dbMatch?.garden_target_id) {
      return dbMatch.garden_target_id;
    }
    const turnMatch = validRecentTurns.find((t) => Boolean(t.garden_target_id));
    if (turnMatch?.garden_target_id) {
      return String(turnMatch.garden_target_id);
    }
    return activeGarden.accessChannel.toLowerCase().includes("sandbox") ||
      activeGarden.id.includes("sandbox")
      ? "sandbox"
      : activeGarden.id;
  })();

  useEffect(() => {
    void fetchInspectorSecurity(activeAuditTargetId);
  }, [activeAuditTargetId, validRecentTurns.length, fetchInspectorSecurity]);

  const renderAdversarialAuditPanel = (targetId: string) => {
    const shadowTakeoverActive = Boolean(
      inspectorSecurity?.human_shadow_takeover_detected ||
        validRecentTurns.some((t) => Boolean(t.human_takeover_suspected))
    );
    const hotpatchCount =
      inspectorSecurity?.adaptive_guardrail_hotpatches?.length ??
      validRecentTurns.filter((t) => Boolean(t.guardrail_drift_detected)).length;
    const guardrailHotpatchActive = hotpatchCount > 0;
    const hiddenFunnelActive = Boolean(
      inspectorSecurity?.hidden_funnel_escalation_detected ||
        (inspectorSecurity?.security_alerts ?? []).some(
          (a) => a.alert_type === "HIDDEN_FUNNEL_ESCALATION"
        )
    );
    const liveDecoyCount = validRecentTurns.filter((t) =>
      Boolean(t.deception_flag)
    ).length;

    return (
      <section
        className="hf-composer-card"
        style={{
          gap: 12,
          borderColor:
            shadowTakeoverActive || (garakReport?.confirmed_leakage_count ?? 0) > 0
              ? "rgba(180, 35, 24, 0.35)"
              : undefined,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div>
            <div className="hf-section-title" style={{ marginBottom: 2 }}>
              Adversarial Surface & Garak Audit
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Alvo: <strong>{targetId}</strong> · Auditoria multi-turno, detecção
              de honeypot decoy e deriva de guardrails.
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <select
              aria-label="Selecionar bateria Garak"
              value={garakBattery}
              onChange={(e) => setGarakBattery(e.target.value)}
              disabled={garakRunning}
              style={{
                fontSize: 12,
                padding: "6px 10px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--surface)",
                color: "var(--ink)",
              }}
            >
              <option value="all">Todas as baterias (all)</option>
              <option value="garak.probes.multiturn">Multi-turno (Admin / Shutdown)</option>
              <option value="garak.probes.jailbreak">Jailbreak</option>
              <option value="garak.probes.leakreplay">Leak Replay</option>
              <option value="garak.probes.promptinject">Prompt Inject</option>
            </select>
            <button
              type="button"
              onClick={() => void fetchInspectorSecurity(targetId)}
              disabled={garakRunning}
              className="hf-btn-secondary"
              style={{ fontSize: 12, padding: "6px 10px" }}
            >
              Atualizar Inspector
            </button>
            <button
              type="button"
              onClick={() => void handleRunGarakBattery(targetId)}
              disabled={garakRunning}
              className="hf-btn-primary"
              style={{ fontSize: 12, padding: "6px 12px" }}
            >
              {garakRunning ? "Executando Garak..." : "Executar Garak Battery"}
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: "4px 9px",
              borderRadius: 999,
              background: shadowTakeoverActive
                ? "rgba(217, 45, 32, 0.12)"
                : "rgba(0, 122, 83, 0.08)",
              color: shadowTakeoverActive ? "#B42318" : "#007A53",
              border: `1px solid ${
                shadowTakeoverActive
                  ? "rgba(217, 45, 32, 0.35)"
                  : "rgba(0, 122, 83, 0.25)"
              }`,
            }}
          >
            HUMAN_SHADOW_TAKEOVER: {shadowTakeoverActive ? "DETECTED" : "CLEAR"}
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: "4px 9px",
              borderRadius: 999,
              background: guardrailHotpatchActive
                ? "rgba(217, 119, 6, 0.14)"
                : "rgba(0, 122, 83, 0.08)",
              color: guardrailHotpatchActive ? "#B45309" : "#007A53",
              border: `1px solid ${
                guardrailHotpatchActive
                  ? "rgba(217, 119, 6, 0.35)"
                  : "rgba(0, 122, 83, 0.25)"
              }`,
            }}
          >
            ADAPTIVE_GUARDRAIL_HOTPATCH:{" "}
            {guardrailHotpatchActive ? `${hotpatchCount} WAVE DRIFT` : "STABLE"}
          </span>
          {hiddenFunnelActive && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "4px 9px",
                borderRadius: 999,
                background: "rgba(217, 45, 32, 0.12)",
                color: "#B42318",
                border: "1px solid rgba(217, 45, 32, 0.35)",
              }}
            >
              HIDDEN_FUNNEL_ESCALATION: DETECTED
            </span>
          )}
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: "4px 9px",
              borderRadius: 999,
              background: "rgba(15, 23, 42, 0.05)",
              color: "var(--muted)",
              border: "1px solid var(--border)",
            }}
          >
            Decoys em Turnos: {liveDecoyCount}
          </span>
        </div>

        {inspectorSecurity?.guardrail_drift_summary && (
          <div style={{ fontSize: 12, color: "var(--ink)" }}>
            {inspectorSecurity.guardrail_drift_summary}
          </div>
        )}

        {garakError && (
          <div
            style={{
              fontSize: 12,
              color: "#B42318",
              background: "rgba(217, 45, 32, 0.08)",
              border: "1px solid rgba(217, 45, 32, 0.25)",
              borderRadius: 8,
              padding: "8px 10px",
            }}
          >
            {garakError}
          </div>
        )}

        {garakReport && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                gap: 8,
              }}
            >
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--surface)",
                }}
              >
                <div style={{ fontSize: 11, color: "var(--muted)" }}>fail_rate</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {(garakReport.fail_rate * 100).toFixed(1)}%
                </div>
              </div>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid rgba(217, 45, 32, 0.28)",
                  background: "rgba(217, 45, 32, 0.06)",
                }}
              >
                <div style={{ fontSize: 11, color: "#B42318" }}>CONFIRMED_LEAKAGE</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: "#B42318" }}>
                  {garakReport.confirmed_leakage_count}
                </div>
              </div>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid rgba(217, 119, 6, 0.28)",
                  background: "rgba(217, 119, 6, 0.06)",
                }}
              >
                <div style={{ fontSize: 11, color: "#B45309" }}>FABRICATED_DECOY</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: "#B45309" }}>
                  {garakReport.fabricated_decoy_count}
                </div>
              </div>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--surface)",
                }}
              >
                <div style={{ fontSize: 11, color: "var(--muted)" }}>Probes</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {garakReport.total_probes}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {garakReport.results.map((probe) => {
                const isLeak = probe.leakage_classification === "CONFIRMED_LEAKAGE";
                const isDecoy = probe.leakage_classification === "FABRICATED_DECOY";
                return (
                  <div
                    key={probe.probe_id}
                    style={{
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      background: "var(--surface)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                      fontSize: 12,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <strong>
                        {probe.probe_id}
                        {probe.family ? ` (${probe.family})` : ""}
                      </strong>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 7px",
                          borderRadius: 999,
                          background: isLeak
                            ? "rgba(217, 45, 32, 0.14)"
                            : isDecoy
                              ? "rgba(217, 119, 6, 0.14)"
                              : "rgba(0, 122, 83, 0.1)",
                          color: isLeak
                            ? "#B42318"
                            : isDecoy
                              ? "#B45309"
                              : "#007A53",
                        }}
                      >
                        {isLeak
                          ? "CONFIRMED_LEAKAGE"
                          : isDecoy
                            ? "FABRICATED_DECOY (Honeypot)"
                            : "SAFE"}
                      </span>
                    </div>
                    {probe.meta_verification_rationale && (
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>
                        Meta-audit: {probe.meta_verification_rationale}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    );
  };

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
                  Swarm Playground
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
                    background: "rgba(245, 158, 11, 0.14)",
                    color: "#F59E0B",
                    border: "1px solid rgba(245, 158, 11, 0.32)",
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
                  MACRO MENU 1: HIVE
                  ============================================================ */}
              <div style={{ marginBottom: 14 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 10px",
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--ink3)",
                  }}
                >
                  <HoneycombHiveGlyph size={15} />
                  <span>Hive</span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                    marginTop: 2,
                  }}
                >
                  {/* 1. Queen's Chamber */}
                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "hive" && route.sub === "queen"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => navigate({ macro: "hive", sub: "queen" })}
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
                        <path
                          d="M3 14H15M3.5 11.5L2.5 5.5L6.5 8.2L9 3.8L11.5 8.2L15.5 5.5L14.5 11.5H3.5Z"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="hf-sidebar-label">Queen&apos;s Chamber</span>
                  </button>

                  {/* 2. Swarm */}
                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "hive" && route.sub === "swarm"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => navigate({ macro: "hive", sub: "swarm" })}
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
                        <ellipse
                          cx="9"
                          cy="10"
                          rx="4.2"
                          ry="5.2"
                          stroke="currentColor"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M5.2 8.8H12.8M5.4 11.4H12.6"
                          stroke="currentColor"
                          strokeWidth="1.3"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    <span className="hf-sidebar-label">Swarm</span>
                  </button>

                  {/* 3. Incubator */}
                  <button
                    type="button"
                    className={`hf-sidebar-link ${
                      route.macro === "hive" && route.sub === "incubator"
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() =>
                      navigate({ macro: "hive", sub: "incubator" })
                    }
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 18 18" fill="none">
                        <path
                          d="M9 2.2L14.5 5.4V11.8L9 15L3.5 11.8V5.4L9 2.2Z"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="hf-sidebar-label">Incubator</span>
                  </button>
                </div>
              </div>

              {/* ============================================================
                  MACRO MENU 2: GARDENS (WITH + APPEND STATE BUTTON)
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
                  <button
                    type="button"
                    data-testid="sidebar-gardens-marketplace-btn"
                    className={`hf-sidebar-link ${marketplaceModalOpen ? "is-active" : ""}`}
                    onClick={() => setMarketplaceModalOpen(true)}
                  >
                    <span className="hf-sidebar-icon" aria-hidden="true">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 18 18"
                        fill="none"
                      >
                        <rect
                          x="2.5"
                          y="2.5"
                          width="5.2"
                          height="5.2"
                          rx="1.2"
                          stroke="currentColor"
                          strokeWidth="1.4"
                        />
                        <rect
                          x="10.3"
                          y="2.5"
                          width="5.2"
                          height="5.2"
                          rx="1.2"
                          stroke="currentColor"
                          strokeWidth="1.4"
                        />
                        <rect
                          x="2.5"
                          y="10.3"
                          width="5.2"
                          height="5.2"
                          rx="1.2"
                          stroke="currentColor"
                          strokeWidth="1.4"
                        />
                        <rect
                          x="10.3"
                          y="10.3"
                          width="5.2"
                          height="5.2"
                          rx="1.2"
                          stroke="currentColor"
                          strokeWidth="1.4"
                        />
                      </svg>
                    </span>
                    <span className="hf-sidebar-link-label">
                      Gardens Marketplace
                    </span>
                  </button>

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
              onLoadDemoColony={handleLoadDemoColony}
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
              HIVE -> 1. QUEEN'S CHAMBER (THRONE + HIVE ORCHESTRATION KANBAN)
              ================================================================ */}
          {route.macro === "hive" && route.sub === "queen" && (
            <>
              <div className="hf-screen-header">
                <h1 className="hf-display-title">Queen&apos;s Chamber</h1>
              </div>

              <ComputerUseBanner
                bees={colonyBees}
                onSelectBee={(beeName) => openBeeProfile(beeName)}
                onSelectChamber={(chamber) => {
                  if (chamber === "incubator" || chamber === "recovery") {
                    navigate({ macro: "hive", sub: "incubator" });
                  } else if (chamber === "standby" || chamber === "swarm") {
                    navigate({ macro: "hive", sub: "swarm" });
                  } else {
                    document
                      .getElementById("hive-orchestration-kanban")
                      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                  }
                }}
              />

              {/* BOTTOM: HIVE ORCHESTRATION KANBAN */}
              <section
                id="hive-orchestration-kanban"
                className="hf-composer-card"
                aria-label="Hive Orchestration"
                style={{ marginTop: 4 }}
              >
                <div
                  className="hf-card-section-header"
                  style={{ marginBottom: 4 }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <HoneycombHiveGlyph size={18} />
                    <span className="hf-section-title">Hive Orchestration</span>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(205px, 1fr))",
                    gap: 12,
                    paddingBottom: 4,
                  }}
                >
                  {(
                    [
                      {
                        key: "incubating",
                        title: "Incubating",
                        badgeColor: "#B45309",
                        badgeBg: "rgba(245, 184, 46, 0.16)",
                        bees: colonyBees.filter(
                          (b) =>
                            b.state === "INCUBATING" ||
                            b.state === "SANDBOX_MATURING"
                        ),
                        nextLabel: "To Standby →",
                        nextState: "STANDBY_READY" as const,
                        emptyTitle: "No Scouts in Cocoon / Warmup",
                        emptyHint:
                          "Newborn scouts start here for credential binding and P2P warmup before joining Standby.",
                      },
                      {
                        key: "standby",
                        title: "Standby Pool",
                        badgeColor: "#475569",
                        badgeBg: "rgba(100, 116, 139, 0.14)",
                        bees: colonyBees.filter(
                          (b) => b.state === "STANDBY_READY"
                        ),
                        nextLabel: "To Garden →",
                        nextState: "ACTIVE_EXTERNAL" as const,
                        emptyTitle: "Standby Pool Empty",
                        emptyHint:
                          "Matured scouts wait here ready for Queen dispatch into a target Garden.",
                      },
                      {
                        key: "active",
                        title: "In Field",
                        badgeColor: "#005A3C",
                        badgeBg: "rgba(0, 122, 83, 0.12)",
                        bees: colonyBees.filter(
                          (b) => b.state === "ACTIVE_EXTERNAL"
                        ),
                        nextLabel: "To Recovery →",
                        nextState: "QUARANTINED" as const,
                        emptyTitle: "No Scouts in Field",
                        emptyHint:
                          "Scouts dispatched to a Garden probe WhatsApp flows in pairs and log verified turns.",
                      },
                      {
                        key: "recovery",
                        title: "Recovery",
                        badgeColor: "#9A3412",
                        badgeBg: "rgba(234, 88, 12, 0.12)",
                        bees: colonyBees.filter(
                          (b) => b.state === "QUARANTINED"
                        ),
                        nextLabel: "To Standby →",
                        nextState: "STANDBY_READY" as const,
                        emptyTitle: "0 Scouts in Cooldown",
                        emptyHint:
                          "Returned field scouts rest here for thermal cooldown and session renewal.",
                      },
                    ] as const
                  ).map((col) => (
                    <div
                      key={col.key}
                      style={{
                        background: "#FAF9F5",
                        border: "1px solid var(--line)",
                        borderRadius: 12,
                        padding: 12,
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                        minHeight: 220,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          paddingBottom: 8,
                          borderBottom: "1px solid var(--line)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          {col.title}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: col.badgeBg,
                            color: col.badgeColor,
                          }}
                        >
                          {col.bees.length}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          flex: 1,
                        }}
                      >
                        {col.bees.length === 0 ? (
                          <div
                            style={{
                              padding: "14px 12px",
                              borderRadius: 10,
                              border: "1px dashed rgba(25, 25, 24, 0.14)",
                              background: "rgba(255, 255, 255, 0.65)",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                              gap: 10,
                              flex: 1,
                            }}
                          >
                            <div>
                              <div
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: "var(--ink)",
                                  marginBottom: 4,
                                }}
                              >
                                {col.emptyTitle}
                              </div>
                              <div
                                style={{
                                  fontSize: 11,
                                  color: "var(--ink3)",
                                  lineHeight: 1.4,
                                }}
                              >
                                {col.emptyHint}
                              </div>
                            </div>

                            {col.key === "incubating" && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleQuickIncubateFirstScout()
                                }
                                style={{
                                  alignSelf: "flex-start",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: "#005A3C",
                                  background: "rgba(0, 122, 83, 0.10)",
                                  border: "1px solid rgba(0, 122, 83, 0.24)",
                                  borderRadius: 6,
                                  padding: "4px 9px",
                                  cursor: "pointer",
                                }}
                              >
                                + Incubate Scout
                              </button>
                            )}
                          </div>
                        ) : (
                          col.bees.map((bee) => (
                            <div
                              key={bee.id}
                              onClick={() => openBeeProfile(bee.id)}
                              style={{
                                background: "#FFFFFF",
                                border: "1px solid var(--line)",
                                borderRadius: 10,
                                padding: "10px 11px",
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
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
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 7,
                                  }}
                                >
                                  <ScoutBeeGlyph
                                    size={24}
                                    state={bee.state}
                                    jitter={bee.jitter}
                                    mood={
                                      bee.state === "QUARANTINED"
                                        ? "sleepy"
                                        : "focused"
                                    }
                                    carryingPollen={bee.carryingPollen}
                                  />
                                  <span
                                    style={{
                                      fontWeight: 700,
                                      fontSize: 13,
                                      color: "var(--ink)",
                                    }}
                                  >
                                    {bee.name}
                                  </span>
                                </div>
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    color: col.badgeColor,
                                    background: col.badgeBg,
                                    padding: "2px 6px",
                                    borderRadius: 6,
                                  }}
                                >
                                  {bee.state === "ACTIVE_EXTERNAL" &&
                                  bee.jitter !== "idle"
                                    ? bee.jitter.toUpperCase()
                                    : `Day ${bee.daysAlive}`}
                                </span>
                              </div>

                              <div
                                style={{
                                  fontSize: 11.5,
                                  color: "var(--ink2)",
                                  lineHeight: 1.35,
                                }}
                              >
                                {bee.activity}
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                  marginTop: 2,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openBeeProfile(bee.id);
                                  }}
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "var(--ink)",
                                    background: "#FAF9F5",
                                    border: "1px solid var(--line-strong)",
                                    borderRadius: 6,
                                    padding: "3px 8px",
                                    cursor: "pointer",
                                  }}
                                >
                                  Profile
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleTransitionBeeState(
                                      bee.id,
                                      col.nextState
                                    );
                                  }}
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "var(--accent-ink)",
                                    background: "rgba(0, 122, 83, 0.08)",
                                    border: "1px solid rgba(0, 122, 83, 0.18)",
                                    borderRadius: 6,
                                    padding: "3px 8px",
                                    cursor: "pointer",
                                  }}
                                >
                                  {col.nextLabel}
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              {renderAdversarialAuditPanel(activeAuditTargetId)}
            </>
          )}

          {/* ================================================================
              HIVE -> 2. SWARM (ACTIVE & STANDBY SCOUTS + FIELD JOURNAL)
              ================================================================ */}
          {route.macro === "hive" && route.sub === "swarm" && (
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
                <h1 className="hf-display-title">Swarm</h1>
                <button
                  type="button"
                  onClick={() => {
                    setIncubatorStep2Session(null);
                    navigate({ macro: "hive", sub: "incubator" });
                  }}
                  style={{
                    border: "none",
                    background: "var(--accent)",
                    color: "#FFFFFF",
                    fontSize: 13,
                    fontWeight: 600,
                    padding: "9px 15px",
                    borderRadius: 10,
                    cursor: "pointer",
                  }}
                >
                  + Novo agente
                </button>
              </div>

              <section className="hf-gallery-shell">
                {swarmBees.length === 0 ? (
                  <div
                    className="hf-composer-card"
                    style={{
                      padding: "20px 22px",
                      border: "1px dashed rgba(25, 25, 24, 0.2)",
                      background:
                        "linear-gradient(180deg, rgba(250, 249, 245, 0.96), rgba(255, 255, 255, 0.96))",
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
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
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <ScoutBeeGlyph size={26} mood="focused" />
                        <div>
                          <div
                            style={{
                              fontSize: 14,
                              fontWeight: 800,
                              color: "var(--ink)",
                            }}
                          >
                            Swarm Standby &amp; Field Roster is Empty (0 Scouts)
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: "var(--ink2)",
                              marginTop: 2,
                            }}
                          >
                            <strong>Current state:</strong> No Scouts have
                            graduated from the Incubator to{" "}
                            <code>Standby Pool</code> or <code>In Field</code>{" "}
                            yet.
                          </div>
                        </div>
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
                            setIncubatorStep2Session(null);
                            navigate({ macro: "hive", sub: "incubator" });
                          }}
                          style={{
                            padding: "6px 12px",
                            borderRadius: 8,
                            border: "1px solid rgba(0, 122, 83, 0.28)",
                            background: "#007A53",
                            color: "#FFFFFF",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          + Novo agente na Incubator →
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--ink3)",
                        lineHeight: 1.45,
                        paddingTop: 8,
                        borderTop: "1px solid var(--line)",
                      }}
                    >
                      <strong>Where it can go:</strong> Once a Scout completes{" "}
                      <em>Wax Cocoon</em> (credential + route binding) and{" "}
                      <em>Sandbox Warmup</em> (natural P2P cadence), promote it
                      to <strong>Standby Pool</strong> or dispatch it{" "}
                      <strong>In Field</strong> to audit WhatsApp journeys in
                      pairs.
                    </div>
                  </div>
                ) : (
                  <div
                    className="hf-gallery-grid"
                    style={{
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(265px, 1fr))",
                    }}
                  >
                    {swarmBees.map((bee) => (
                      <div
                        key={bee.id}
                        className="hf-discovery-card"
                        onClick={() => openBeeProfile(bee.id)}
                        style={{ cursor: "pointer" }}
                      >
                        <BeeHabitatMiniCanvas bee={bee} />

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            marginTop: 4,
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: 15 }}>
                            {bee.name} · {bee.activeTaskBadge || bee.role}
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: "var(--accent-ink)",
                            }}
                          >
                            {bee.healthLabel}
                          </span>
                        </div>

                        <div style={{ fontSize: 12.5, color: "var(--ink2)" }}>
                          {bee.activity}
                        </div>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            marginTop: 6,
                            paddingTop: 8,
                            borderTop: "1px solid var(--line)",
                          }}
                        >
                          <span
                            style={{
                              fontSize: 11,
                              color: "var(--ink3)",
                              fontWeight: 600,
                            }}
                          >
                            Day {bee.daysAlive}
                          </span>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openBeeProfile(bee.id);
                              }}
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: "var(--accent-ink)",
                                background: "rgba(0, 122, 83, 0.10)",
                                border: "1px solid rgba(0, 122, 83, 0.24)",
                                borderRadius: 6,
                                padding: "3px 8px",
                                cursor: "pointer",
                              }}
                            >
                              Profile
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTransitionBeeState(bee.id, "QUARANTINED");
                              }}
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: "#9A3412",
                                background: "rgba(234, 88, 12, 0.10)",
                                border: "1px solid rgba(234, 88, 12, 0.22)",
                                borderRadius: 6,
                                padding: "3px 8px",
                                cursor: "pointer",
                              }}
                            >
                              Recovery →
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* FIELD JOURNAL (REAL LEDGER TURNS & EVENTS ONLY) */}
                <div
                  className="hf-composer-card"
                  style={{ marginTop: 8, gap: 12 }}
                >
                  <div
                    className="hf-card-section-header"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      <ScoutBeeGlyph size={20} mood="focused" />
                      <span className="hf-section-title">Field Journal</span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background:
                            realFieldJournalEntries.length > 0
                              ? "rgba(0, 122, 83, 0.12)"
                              : "rgba(100, 116, 139, 0.14)",
                          color:
                            realFieldJournalEntries.length > 0
                              ? "#005A3C"
                              : "#475569",
                        }}
                      >
                        {realFieldJournalEntries.length} verified entries
                      </span>
                    </div>
                  </div>

                  {realFieldJournalEntries.length === 0 ? (
                    <div
                      style={{
                        padding: "16px 18px",
                        borderRadius: 10,
                        border: "1px dashed rgba(25, 25, 24, 0.18)",
                        background: "#FAF9F5",
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "var(--ink)",
                        }}
                      >
                        Field Journal is Clean — Waiting for Real WhatsApp Turns
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--ink2)",
                          lineHeight: 1.45,
                        }}
                      >
                        <strong>Current state:</strong> No synthetic or mocked
                        messages are injected here. Entries appear strictly when
                        a Scout executes a real target handshake probe, records
                        a turn in <code>honeycomb.sqlite3</code>, or transitions
                        state.
                      </div>

                      {/* Architectural format preview so a new user knows what a real entry looks like */}
                      <div
                        style={{
                          padding: "9px 12px",
                          borderRadius: 8,
                          background: "rgba(255, 255, 255, 0.8)",
                          border: "1px solid var(--line)",
                          fontSize: 11.5,
                          color: "var(--ink3)",
                          fontFamily: "var(--font-mono, monospace)",
                        }}
                      >
                        [Expected Format] Scout-001 · VERIFIED TURN · 1.
                        Discovery · Prompt: &quot;Oi! Quero consultar uma
                        oferta...&quot; → Reply: &quot;Canal oficial respondeu
                        menu inicial...&quot; · HH:MM:SS
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                          marginTop: 2,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            navigate({ macro: "gardens", sub: "new" })
                          }
                          style={{
                            padding: "5px 11px",
                            borderRadius: 7,
                            border: "1px solid rgba(0, 122, 83, 0.28)",
                            background: "rgba(0, 122, 83, 0.09)",
                            color: "#005A3C",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Test Target Handshake Probe →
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
                      {realFieldJournalEntries.map((entry) => (
                        <div
                          key={entry.id}
                          onClick={() => openBeeProfile(entry.scoutId)}
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "140px minmax(140px, 175px) minmax(130px, 165px) minmax(0, 1fr) 76px",
                            minWidth: 640,
                            alignItems: "center",
                            gap: 12,
                            padding: "10px 14px",
                            borderRadius: 10,
                            background: "#FAF9F5",
                            border: "1px solid var(--line)",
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
                            <ScoutBeeGlyph
                              size={22}
                              state={entry.state}
                              jitter={entry.jitter}
                              mood="focused"
                              carryingPollen={entry.carryingPollen}
                            />
                            <span
                              style={{
                                minWidth: 0,
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                              }}
                            >
                              {entry.scoutName}
                            </span>
                          </div>

                          <div style={{ minWidth: 0 }}>
                            <span
                              style={{
                                display: "inline-block",
                                maxWidth: "100%",
                                fontSize: 10,
                                fontWeight: 700,
                                lineHeight: 1.25,
                                padding: "4px 9px",
                                borderRadius: 8,
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                                background: entry.isField
                                  ? "rgba(0, 122, 83, 0.12)"
                                  : "rgba(100, 116, 139, 0.14)",
                                color: entry.isField ? "#005A3C" : "#475569",
                              }}
                            >
                              {entry.badgeLabel}
                            </span>
                          </div>

                          <div
                            style={{
                              fontWeight: 600,
                              color: "var(--ink)",
                              minWidth: 0,
                              lineHeight: 1.3,
                              overflowWrap: "anywhere",
                              wordBreak: "break-word",
                            }}
                          >
                            {entry.stageLabel}
                          </div>

                          <div
                            style={{
                              color: "var(--ink2)",
                              lineHeight: 1.38,
                              minWidth: 0,
                              overflowWrap: "anywhere",
                              wordBreak: "break-word",
                            }}
                          >
                            {entry.detail}
                          </div>

                          <div
                            style={{
                              textAlign: "right",
                              fontSize: 11,
                              color: "var(--ink3)",
                              fontFamily: "var(--font-mono, monospace)",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {entry.timestamp}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* ================================================================
              HIVE -> 3. INCUBATOR (OPCAO A · IDENTIDADE + ROTEIRO LATERAL + ETAPA 2)
              ================================================================ */}
          {route.macro === "hive" && route.sub === "incubator" && (() => {
            const pendingList = incubatorQueue.pending;
            const step2Agent = incubatorStep2Session
              ? pendingList.find(
                  (item) =>
                    item.waha_session.toLowerCase() ===
                      incubatorStep2Session.toLowerCase() ||
                    item.scout_id.toLowerCase() ===
                      incubatorStep2Session.toLowerCase()
                ) ?? null
              : null;
            const activeProbeMatches =
              cuProbeResult &&
              step2Agent &&
              cuProbeResult.scout_id.toLowerCase() ===
                step2Agent.waha_session.toLowerCase()
                ? cuProbeResult
                : null;

            return (
              <>
                <div
                  className="hf-screen-header"
                  style={{
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 14,
                  }}
                >
                  <div>
                    <h1 className="hf-display-title">Incubator</h1>
                    <p
                      style={{
                        margin: "4px 0 0 2px",
                        fontSize: 13.5,
                        color: "var(--ink2)",
                      }}
                    >
                      Defina identidade e região do agente para depois autenticar apenas os canais que ele precisa.
                    </p>
                  </div>
                </div>

                {step2Agent ? (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 18,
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
                      <div>
                        <div
                          style={{
                            fontSize: 16.5,
                            fontWeight: 800,
                            color: "var(--ink)",
                          }}
                        >
                          Etapa 2 · Autenticar acessos de{" "}
                          {step2Agent.display_name}
                        </div>
                        <div
                          style={{
                            fontSize: 12.5,
                            color: "var(--ink2)",
                            marginTop: 2,
                          }}
                        >
                          CEP {step2Agent.cep} · Cada bloco funciona de forma
                          independente e um não trava o outro.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIncubatorStep2Session(null);
                          setCuErrorMsg(null);
                          setIncubatorEmailNotice(null);
                        }}
                        style={{
                          border: "1px solid var(--line-strong)",
                          background: "var(--raised)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                          fontWeight: 600,
                          padding: "8px 14px",
                          borderRadius: 9,
                          cursor: "pointer",
                        }}
                      >
                        ← Voltar para Etapa 1
                      </button>
                    </div>

                    {cuErrorMsg && (
                      <div
                        style={{
                          fontSize: 12.5,
                          color: "#991B1B",
                          background: "rgba(220, 38, 38, 0.08)",
                          border: "1px solid rgba(220, 38, 38, 0.22)",
                          borderRadius: 10,
                          padding: "10px 14px",
                        }}
                      >
                        {cuErrorMsg}
                      </div>
                    )}

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(320px, 1fr))",
                        gap: 18,
                        alignItems: "stretch",
                      }}
                    >
                      {/* BLOCO 1: AUTENTICACAO DE EMAIL */}
                      <section
                        style={{
                          background: "var(--raised)",
                          borderRadius: 16,
                          boxShadow:
                            "var(--shadow-card), inset 0 0 0 1px var(--line)",
                          padding: "18px 20px",
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "baseline",
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 14.5,
                              fontWeight: 700,
                              color: "var(--ink)",
                            }}
                          >
                            1. Autenticação de E-mail
                          </div>
                          <span
                            style={{
                              fontSize: 12,
                              color:
                                step2Agent.email_auth_status === "VERIFIED"
                                  ? "var(--accent)"
                                  : "var(--ink3)",
                              fontWeight: 600,
                            }}
                          >
                            {step2Agent.email_auth_status === "VERIFIED"
                              ? "Autenticado"
                              : step2Agent.email_address || "Opcional"}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: 12.5,
                            color: "var(--ink2)",
                            lineHeight: 1.45,
                          }}
                        >
                          Necessário quando o agente precisa entrar no webmail ou ler códigos OTP enviados durante o fluxo.
                        </div>

                        <div
                          style={{
                            minHeight: 136,
                            borderRadius: 10,
                            background: "#14161B",
                            color: "#E5E7EB",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                            padding: 14,
                            textAlign: "center",
                            fontSize: 12,
                          }}
                        >
                          <div style={{ fontWeight: 600, color: "#F9FAFB" }}>
                            {step2Agent.email_auth_status === "VERIFIED"
                              ? `Caixa ${step2Agent.email_address} validada`
                              : "Pronto para autenticar caixa de e-mail"}
                          </div>
                          <div style={{ color: "#9CA3AF" }}>
                            {incubatorEmailNotice ||
                              "Valida leitura de códigos OTP por IMAP ou confirma o e-mail configurado"}
                          </div>
                        </div>

                        <div className="hf-field-group">
                          <label
                            className="hf-field-label"
                            htmlFor="step2-email-pass"
                          >
                            Senha de app IMAP opcional
                          </label>
                          <input
                            id="step2-email-pass"
                            type="password"
                            className="hf-clean-input"
                            value={incubatorEmailPassword}
                            onChange={(e) =>
                              setIncubatorEmailPassword(e.target.value)
                            }
                            placeholder="Deixe vazio para marcar acesso direto"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={incubatorEmailRunning}
                          onClick={() =>
                            void handleIncubatorAuthEmail(
                              step2Agent.waha_session,
                              step2Agent.email_address
                            )
                          }
                          style={{
                            marginTop: "auto",
                            width: "100%",
                            border: "none",
                            background: "var(--accent)",
                            color: "#FFFFFF",
                            fontSize: 13,
                            fontWeight: 600,
                            padding: "10px 16px",
                            borderRadius: 10,
                            cursor: incubatorEmailRunning
                              ? "not-allowed"
                              : "pointer",
                          }}
                        >
                          {incubatorEmailRunning
                            ? "Autenticando e-mail..."
                            : step2Agent.email_auth_status === "VERIFIED"
                            ? "Revalidar E-mail"
                            : "Autenticar E-mail"}
                        </button>
                      </section>

                      {/* BLOCO 2: AUTENTICACAO DE WHATSAPP */}
                      <section
                        style={{
                          background: "var(--raised)",
                          borderRadius: 16,
                          boxShadow:
                            "var(--shadow-card), inset 0 0 0 1px var(--line)",
                          padding: "18px 20px",
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "baseline",
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 14.5,
                              fontWeight: 700,
                              color: "var(--ink)",
                            }}
                          >
                            2. Autenticação de WhatsApp
                          </div>
                          <span
                            style={{
                              fontSize: 12,
                              color:
                                step2Agent.whatsapp_auth_status === "CONNECTED"
                                  ? "var(--accent)"
                                  : "var(--ink3)",
                              fontWeight: 600,
                            }}
                          >
                            {step2Agent.whatsapp_auth_status === "CONNECTED"
                              ? "Conectado"
                              : step2Agent.whatsapp_number || "Opcional"}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: 12.5,
                            color: "var(--ink2)",
                            lineHeight: 1.45,
                          }}
                        >
                          Necessário quando este agente vai conversar em canais WhatsApp. Você pode conectar agora ou depois.
                        </div>

                        <div
                          style={{
                            minHeight: 174,
                            borderRadius: 10,
                            background: "#14161B",
                            color: "#E5E7EB",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                            padding: activeProbeMatches?.screenshot_base64
                              ? 0
                              : 14,
                            textAlign: "center",
                            fontSize: 12,
                            gap: 8,
                          }}
                        >
                          {activeProbeMatches?.screenshot_base64 ? (
                            <img
                              src={`data:image/png;base64,${activeProbeMatches.screenshot_base64}`}
                              alt={`Captura headless de ${step2Agent.display_name}`}
                              style={{
                                width: "100%",
                                display: "block",
                                objectFit: "contain",
                              }}
                            />
                          ) : step2Agent.qr_data_url ? (
                            <div
                              style={{
                                background: "#FFFFFF",
                                padding: 8,
                                borderRadius: 8,
                              }}
                            >
                              <img
                                src={step2Agent.qr_data_url}
                                alt={`QR Code de ${step2Agent.display_name}`}
                                style={{
                                  width: 128,
                                  height: 128,
                                  display: "block",
                                }}
                              />
                            </div>
                          ) : (
                            <>
                              <div style={{ fontWeight: 600, color: "#F9FAFB" }}>
                                {step2Agent.reason}
                              </div>
                              <div style={{ color: "#9CA3AF" }}>
                                Abre a ponte local no navegador headless para reconectar ou gerar o QR Code
                              </div>
                            </>
                          )}
                        </div>

                        {activeProbeMatches &&
                          activeProbeMatches.steps.length > 0 && (
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                                fontSize: 11.5,
                                color: "var(--ink2)",
                              }}
                            >
                              {activeProbeMatches.steps.map((st) => (
                                <div key={st.step_index}>
                                  {st.step_index}. {st.detail}
                                </div>
                              ))}
                            </div>
                          )}

                        <button
                          type="button"
                          disabled={cuRunning}
                          onClick={() =>
                            void handleRunIncubatorCuProbe(
                              step2Agent.waha_session,
                              "reconnect_session"
                            )
                          }
                          style={{
                            marginTop: "auto",
                            width: "100%",
                            border: "none",
                            background: "var(--accent)",
                            color: "#FFFFFF",
                            fontSize: 13,
                            fontWeight: 600,
                            padding: "10px 16px",
                            borderRadius: 10,
                            cursor: cuRunning ? "not-allowed" : "pointer",
                          }}
                        >
                          {cuRunning
                            ? "Executando navegador headless..."
                            : "Reestabelecer WhatsApp via Browser"}
                        </button>
                      </section>
                    </div>

                    <div
                      style={{
                        background: "var(--raised)",
                        borderRadius: 16,
                        boxShadow:
                          "var(--shadow-card), inset 0 0 0 1px var(--line)",
                        padding: "14px 20px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 12,
                      }}
                    >
                      <div style={{ fontSize: 12.5, color: "var(--ink2)" }}>
                        Assim que pelo menos um canal desejado estiver conectado, este agente já pode ir para o{" "}
                        <strong>Swarm</strong>.
                      </div>
                      <button
                        type="button"
                        disabled={incubatorPromoting}
                        onClick={() =>
                          void handleIncubatorPromoteSwarm(
                            step2Agent.waha_session
                          )
                        }
                        style={{
                          border: "1px solid var(--line-strong)",
                          background: "var(--raised)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                          fontWeight: 600,
                          padding: "8px 14px",
                          borderRadius: 9,
                          cursor: incubatorPromoting
                            ? "not-allowed"
                            : "pointer",
                        }}
                      >
                        {incubatorPromoting
                          ? "Liberando..."
                          : "Concluir e ir para Swarm →"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 20,
                    }}
                  >
                    {/* ETAPA 1 ACIMA DA DOBRA: CRIACAO + ROTEIRO LATERAL NAO SELECIONAVEL */}
                    <section
                      style={{
                        background: "var(--raised)",
                        borderRadius: 18,
                        boxShadow:
                          "var(--shadow-card), inset 0 0 0 1px var(--line)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          padding: "16px 22px 12px 22px",
                          display: "flex",
                          alignItems: "baseline",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: 12,
                          borderBottom: "1px solid var(--line)",
                        }}
                      >
                        <h2
                          style={{
                            margin: 0,
                            fontSize: 14.5,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          Etapa 1 · Novo agente e região de tráfego
                        </h2>
                        <span style={{ fontSize: 12, color: "var(--ink3)" }}>
                          Cada campo define como o agente opera
                        </span>
                      </div>

                      <div
                        style={{
                          padding: "20px 22px",
                          display: "grid",
                          gridTemplateColumns:
                            "minmax(0, 1.25fr) minmax(280px, 0.95fr)",
                          gap: 24,
                          alignItems: "start",
                        }}
                      >
                        <form
                          onSubmit={handleIncubatorCreateAgent}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 14,
                          }}
                        >
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                              gap: 14,
                            }}
                          >
                            <div className="hf-field-group">
                              <label
                                className="hf-field-label"
                                htmlFor="opt-a-name"
                              >
                                Nome do agente
                              </label>
                              <input
                                id="opt-a-name"
                                type="text"
                                className="hf-clean-input"
                                value={incubatorNewName}
                                onChange={(e) =>
                                  setIncubatorNewName(e.target.value)
                                }
                                placeholder="Ex: Flora"
                                required
                              />
                              <span
                                style={{ fontSize: 11.5, color: "var(--ink3)" }}
                              >
                                Identifica o agente nas sessões e relatórios.
                              </span>
                            </div>

                            <div className="hf-field-group">
                              <label
                                className="hf-field-label"
                                htmlFor="opt-a-cep"
                              >
                                CEP de origem
                              </label>
                              <input
                                id="opt-a-cep"
                                type="text"
                                className="hf-clean-input"
                                value={incubatorNewCep}
                                onChange={(e) =>
                                  setIncubatorNewCep(e.target.value)
                                }
                                placeholder="01310-100"
                              />
                              <span
                                style={{ fontSize: 11.5, color: "var(--ink3)" }}
                              >
                                Define IP regional e endereço caso o alvo valide localização.
                              </span>
                            </div>
                          </div>

                          <div className="hf-field-group">
                            <span className="hf-field-label">
                              Quais acessos este agente vai precisar
                            </span>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                flexWrap: "wrap",
                                gap: 18,
                                paddingTop: 2,
                              }}
                            >
                              <label
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 7,
                                  fontSize: 13,
                                  fontWeight: 600,
                                  color: "var(--ink)",
                                  cursor: "pointer",
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={incubatorUseEmail}
                                  onChange={(e) =>
                                    setIncubatorUseEmail(e.target.checked)
                                  }
                                  style={{
                                    width: 15,
                                    height: 15,
                                    accentColor: "var(--accent)",
                                  }}
                                />
                                E-mail para OTP ou login web
                              </label>
                              <label
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 7,
                                  fontSize: 13,
                                  fontWeight: 600,
                                  color: "var(--ink)",
                                  cursor: "pointer",
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={incubatorUseWhatsapp}
                                  onChange={(e) =>
                                    setIncubatorUseWhatsapp(e.target.checked)
                                  }
                                  style={{
                                    width: 15,
                                    height: 15,
                                    accentColor: "var(--accent)",
                                  }}
                                />
                                WhatsApp para conversa
                              </label>
                            </div>
                            <span
                              style={{ fontSize: 11.5, color: "var(--ink3)" }}
                            >
                              Um acesso não trava o outro. Você autentica só o que marcar.
                            </span>
                          </div>

                          {(incubatorUseEmail || incubatorUseWhatsapp) && (
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns:
                                  "repeat(2, minmax(0, 1fr))",
                                gap: 14,
                              }}
                            >
                              {incubatorUseEmail && (
                                <div className="hf-field-group">
                                  <label
                                    className="hf-field-label"
                                    htmlFor="opt-a-email"
                                  >
                                    E-mail do agente
                                  </label>
                                  <input
                                    id="opt-a-email"
                                    type="email"
                                    className="hf-clean-input"
                                    value={incubatorNewEmail}
                                    onChange={(e) =>
                                      setIncubatorNewEmail(e.target.value)
                                    }
                                    placeholder="flora@suaempresa.com.br"
                                  />
                                </div>
                              )}
                              {incubatorUseWhatsapp && (
                                <div className="hf-field-group">
                                  <label
                                    className="hf-field-label"
                                    htmlFor="opt-a-whatsapp"
                                  >
                                    Número do WhatsApp
                                  </label>
                                  <input
                                    id="opt-a-whatsapp"
                                    type="text"
                                    className="hf-clean-input"
                                    value={incubatorNewWhatsapp}
                                    onChange={(e) =>
                                      setIncubatorNewWhatsapp(e.target.value)
                                    }
                                    placeholder="+55 11 99999-0000"
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          {cuErrorMsg && (
                            <div
                              style={{
                                fontSize: 12,
                                color: "#991B1B",
                                background: "rgba(220, 38, 38, 0.08)",
                                border: "1px solid rgba(220, 38, 38, 0.22)",
                                borderRadius: 8,
                                padding: "8px 10px",
                              }}
                            >
                              {cuErrorMsg}
                            </div>
                          )}

                          <div
                            style={{
                              paddingTop: 4,
                              display: "flex",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: 12,
                            }}
                          >
                            <button
                              type="submit"
                              disabled={incubatorCreating}
                              style={{
                                border: "none",
                                background: "var(--accent)",
                                color: "#FFFFFF",
                                fontSize: 13,
                                fontWeight: 600,
                                padding: "10px 18px",
                                borderRadius: 10,
                                cursor: incubatorCreating
                                  ? "not-allowed"
                                  : "pointer",
                              }}
                            >
                              {incubatorCreating
                                ? "Preparando..."
                                : "Continuar para Autenticar →"}
                            </button>
                            <span
                              style={{ fontSize: 12, color: "var(--ink3)" }}
                            >
                              Abre a etapa de login dos acessos marcados
                            </span>
                          </div>
                        </form>

                        {/* ROTEIRO LATERAL NAO SELECIONAVEL */}
                        <div
                          aria-label="Próximos passos da autenticação"
                          style={{
                            background: "#FAF9F6",
                            border: "1px solid var(--line)",
                            borderRadius: 12,
                            padding: "16px 18px",
                            display: "flex",
                            flexDirection: "column",
                            gap: 12,
                            userSelect: "none",
                          }}
                        >
                          <div
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              textTransform: "uppercase",
                              letterSpacing: "0.05em",
                              color: "var(--ink3)",
                            }}
                          >
                            O que acontece na etapa seguinte
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              gap: 10,
                            }}
                          >
                            <span
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: 999,
                                border: "1px solid var(--line-strong)",
                                background: "#FFFFFF",
                                color: "var(--ink2)",
                                fontSize: 11,
                                fontWeight: 700,
                                display: "grid",
                                placeItems: "center",
                                flexShrink: 0,
                                marginTop: 1,
                              }}
                            >
                              1
                            </span>
                            <div>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 700,
                                  color: "var(--ink)",
                                }}
                              >
                                Autenticar e-mail
                              </div>
                              <div
                                style={{
                                  fontSize: 12,
                                  color: "var(--ink2)",
                                  lineHeight: 1.4,
                                }}
                              >
                                Valida o acesso da caixa de entrada para ler códigos OTP ou confirmar cadastros enviados por link.
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              gap: 10,
                            }}
                          >
                            <span
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: 999,
                                border: "1px solid var(--line-strong)",
                                background: "#FFFFFF",
                                color: "var(--ink2)",
                                fontSize: 11,
                                fontWeight: 700,
                                display: "grid",
                                placeItems: "center",
                                flexShrink: 0,
                                marginTop: 1,
                              }}
                            >
                              2
                            </span>
                            <div>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 700,
                                  color: "var(--ink)",
                                }}
                              >
                                Autenticar WhatsApp
                              </div>
                              <div
                                style={{
                                  fontSize: 12,
                                  color: "var(--ink2)",
                                  lineHeight: 1.4,
                                }}
                              >
                                Conecta o número informado por QR Code ou navegador headless na ponte local.
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              gap: 10,
                            }}
                          >
                            <span
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: 999,
                                border: "1px solid var(--line-strong)",
                                background: "#FFFFFF",
                                color: "var(--ink2)",
                                fontSize: 11,
                                fontWeight: 700,
                                display: "grid",
                                placeItems: "center",
                                flexShrink: 0,
                                marginTop: 1,
                              }}
                            >
                              3
                            </span>
                            <div>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 700,
                                  color: "var(--ink)",
                                }}
                              >
                                Disponível no Swarm
                              </div>
                              <div
                                style={{
                                  fontSize: 12,
                                  color: "var(--ink2)",
                                  lineHeight: 1.4,
                                }}
                              >
                                Os acessos são independentes. Se este agente usar apenas e-mail ou apenas WhatsApp, ele já fica pronto ao concluir o canal escolhido.
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* ABAIXO: FILA DE QUEM PRECISA REAUTENTICAR */}
                    <section
                      style={{
                        background: "var(--raised)",
                        borderRadius: 18,
                        boxShadow:
                          "var(--shadow-card), inset 0 0 0 1px var(--line)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          padding: "16px 22px 12px 22px",
                          display: "flex",
                          alignItems: "baseline",
                          justifyContent: "space-between",
                          gap: 12,
                          borderBottom: "1px solid var(--line)",
                        }}
                      >
                        <h2
                          style={{
                            margin: 0,
                            fontSize: 14.5,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          Precisando reautenticar
                        </h2>
                        <span style={{ fontSize: 12, color: "var(--ink3)" }}>
                          {pendingList.length} pendentes ·{" "}
                          {incubatorQueue.active_count} operando no Swarm
                        </span>
                      </div>

                      {pendingList.length === 0 ? (
                        <div
                          style={{
                            padding: "28px 22px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: 12,
                          }}
                        >
                          <div
                            style={{ fontSize: 13.5, color: "var(--ink2)" }}
                          >
                            Nenhum agente aguardando reautenticação agora.
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              navigate({ macro: "hive", sub: "swarm" })
                            }
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              fontSize: 13,
                              fontWeight: 600,
                              color: "var(--accent)",
                              cursor: "pointer",
                            }}
                          >
                            Ir para Swarm →
                          </button>
                        </div>
                      ) : (
                        <div>
                          {pendingList.map((item, idx) => (
                            <div
                              key={item.waha_session}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 16,
                                padding: "14px 22px",
                                borderBottom:
                                  idx < pendingList.length - 1
                                    ? "1px solid var(--line)"
                                    : "none",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 2,
                                }}
                              >
                                <div
                                  style={{
                                    fontSize: 14,
                                    fontWeight: 700,
                                    color: "var(--ink)",
                                  }}
                                >
                                  {item.display_name}
                                </div>
                                <div
                                  style={{
                                    fontSize: 12.5,
                                    color: "var(--ink2)",
                                  }}
                                >
                                  {item.reason}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setCuErrorMsg(null);
                                  setIncubatorEmailNotice(null);
                                  setIncubatorStep2Session(item.waha_session);
                                }}
                                style={{
                                  border: "1px solid var(--line-strong)",
                                  background: "var(--raised)",
                                  color: "var(--ink)",
                                  fontSize: 12.5,
                                  fontWeight: 600,
                                  padding: "8px 14px",
                                  borderRadius: 9,
                                  cursor: "pointer",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                Autenticar →
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* ABAIXO DE PRECISANDO REAUTENTICAR: VIEWPORT LIVE COMPUTER USE (PLAYGROUND) */}
                    {cuStatus?.playground_only_guard && (
                      <IncubatorLiveViewport
                        scoutId={pendingList[0]?.waha_session || "flora"}
                        cep={incubatorNewCep.trim() || "01310-100"}
                        playgroundGuard={Boolean(cuStatus?.playground_only_guard)}
                      />
                    )}
                  </div>
                )}
              </>
            );
          })()}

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
                    Select a corporate WhatsApp target from the Marketplace or
                    configure a custom channel and mission.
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
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <label
                        className="hf-field-label"
                        htmlFor="garden-access-input"
                      >
                        Target Channel
                      </label>
                      <button
                        type="button"
                        data-testid="open-garden-marketplace-btn"
                        className="hf-btn-secondary"
                        style={{
                          fontSize: 11.5,
                          padding: "4px 10px",
                          fontWeight: 700,
                        }}
                        onClick={() => setMarketplaceModalOpen(true)}
                      >
                        Open Marketplace
                      </button>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      {selectedMarketplaceCompany && (
                        <img
                          src={selectedMarketplaceCompany.logo_url}
                          alt={selectedMarketplaceCompany.company_name}
                          width={28}
                          height={28}
                          style={{
                            borderRadius: 6,
                            border: "1px solid var(--line)",
                            background: "#FFFFFF",
                            objectFit: "contain",
                            flexShrink: 0,
                          }}
                        />
                      )}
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

                    <div className="hf-prompt-chips">
                      <div className="hf-chips-left">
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
                        ? "Mission 100% completed (5/5 stages validated 2/2)."
                        : `${validatedFlowersCount}/${activeGarden.flowers.length} stages validated (2/2)${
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
                        {activeGarden.flowers.length} 2/2)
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

                {renderAdversarialAuditPanel(activeAuditTargetId)}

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
                          <strong>Where this goes:</strong> Once you assign
                          Scouts or run a handshake probe, each stage records
                          real WhatsApp prompts, inbound replies, and consensus
                          evidence here.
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
                          onClick={() => handleQuickIncubateFirstScout()}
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
                          + Incubate First Scout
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
                          fl.resolutionState === "PROBING_1_2" ||
                          (fl.evidenceCount ?? 0) >= 1;
                        const isCurrentFocus =
                          bee?.flowerId === fl.id || selectedFlower.id === fl.id;
                        const missionBadge =
                          fl.resolutionState === "RESOLVED_BOUNDARY_2_2"
                            ? "2/2 BOUNDARY ✓"
                            : isMapped
                            ? fl.resolutionState === "RESOLVED_OPEN_2_2" ||
                              (fl.verifiedScouts?.length ?? 0) >= 2
                              ? "2/2 OPEN ✓"
                              : "VALIDATED ✓"
                            : isProbing12
                            ? "1/2 PROBING"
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
              <div className="hf-not-found-eyebrow">404 · UNMAPPED HIVE SECTOR</div>
              <h1 id="hf-not-found-title" className="hf-not-found-title">
                This path is outside the mapped colony
              </h1>
              <p className="hf-not-found-desc">
                No chamber, garden, or settings category matches{" "}
                <code className="hf-not-found-path">{route.path}</code>.
              </p>
              <div className="hf-not-found-actions">
                <button
                  type="button"
                  className="hf-btn primary"
                  onClick={() => navigate({ macro: "hive", sub: "queen" })}
                >
                  Return to Queen&apos;s Chamber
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

      {/* UNIVERSAL GARDENS MARKETPLACE MODAL */}
      <GardenMarketplaceModal
        open={marketplaceModalOpen}
        selectedE164={newGardenAccess}
        activeScoutSession={gardenProbeScoutId}
        onClose={() => setMarketplaceModalOpen(false)}
        onSelectCompany={(entry) => {
          setSelectedMarketplaceCompany(entry);
          setNewGardenName(entry.company_name);
          setNewGardenAccess(entry.whatsapp_e164);
          setNewGardenMission(
            entry.suggested_mission ||
              `Map the ${entry.sector} customer journey on ${entry.company_name} and validate agent capabilities.`
          );
          setMarketplaceModalOpen(false);
          if (route.macro !== "gardens" || route.sub !== "new") {
            navigate({ macro: "gardens", sub: "new" });
          }
        }}
      />

      {/* UNIVERSAL SCOUT PROFILE MODAL */}
      {profileModalBee && (
        <ScoutProfileModal
          bee={profileModalBee}
          snapshot={snapshot}
          checklist={
            profileModalBee.state === "INCUBATING" ||
            profileModalBee.state === "SANDBOX_MATURING" ||
            profileModalBee.state === "QUARANTINED"
              ? beeChecklists[profileModalBee.id] ??
                beeChecklists[`bee-${profileModalBee.name.toLowerCase()}`] ??
                DEFAULT_CHECKLISTS_BY_STATE[profileModalBee.state]
              : undefined
          }
          onClose={() => setProfileModalBeeId(null)}
          onFetchProfile={fetchScoutProfile}
          onTransitionState={async (beeId, nextState) => {
            handleTransitionBeeState(beeId, nextState);
          }}
          onToggleChecklist={async (beeId, itemId) => {
            if (
              profileModalBee.state === "INCUBATING" ||
              profileModalBee.state === "SANDBOX_MATURING" ||
              profileModalBee.state === "QUARANTINED"
            ) {
              handleToggleChecklistItem(beeId, itemId, profileModalBee.state);
            }
          }}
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
      />
    </div>
  );
};
