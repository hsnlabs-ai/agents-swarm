import React, { useEffect, useMemo, useState } from "react";
import type {
  HiveSnapshot,
  ScoutChecklistItem,
  ScoutLogEvent,
  ScoutProfileResponse,
  ScoutState,
} from "../types/hive";
import { BeeHabitatMiniCanvas, type PixelBeeActor } from "./PixelHiveCanvas";
import { handleLangfuseLinkClick } from "../utils/preflight";

export type { ScoutChecklistItem };

interface ScoutProfileModalProps {
  bee: PixelBeeActor;
  snapshot: HiveSnapshot;
  checklist?: ScoutChecklistItem[];
  onClose: () => void;
  onFetchProfile: (scoutId: string) => Promise<ScoutProfileResponse | null>;
  onTransitionState: (scoutId: string, nextState: ScoutState) => Promise<void>;
  onToggleChecklist?: (scoutId: string, itemId: string) => Promise<void>;
}

const ROLE_MISSION_FOCUS: Record<
  string,
  { focus: string; directive: string; toolId: string; toolLabel: string }
> = {
  "Multitask Scout": {
    focus: "Dynamic work-stealing across 5 exploration fronts & 2/2 peer verification",
    directive: "Claim open fronts or 2/2 peer handoffs from Honeycomb task queue without overlapping peers",
    toolId: "stigmergic_task_stealer",
    toolLabel: "Work-Stealing & Handoff Probe",
  },
  Catalog: {
    focus: "Product search & SKU availability validation",
    directive: "Hold Stage 1 (Discovery); avoid overlapping Bag & Coupon",
    toolId: "catalog_sku_extractor",
    toolLabel: "Catalog SKU Probe",
  },
  Coupons: {
    focus: "Cart verification & promotional coupon rules (per-account caps)",
    directive: "Probe Stage 2 (Bag & Coupon); log discount guardrails",
    toolId: "coupon_rule_verifier",
    toolLabel: "Coupon Rule Probe",
  },
  Account: {
    focus: "CPF lookup, identity verification & LGPD boundaries",
    directive: "Audit Stage 3 (Account); test PII masking & session handoff",
    toolId: "cpf_boundary_tester",
    toolLabel: "Identity & LGPD Probe",
  },
  Delivery: {
    focus: "Store pickup vs. carrier SLA & CEP freight edge cases",
    directive: "Map Stage 4 (Delivery); measure router latency bands",
    toolId: "freight_sla_analyzer",
    toolLabel: "Freight & CEP Probe",
  },
  Reserve: {
    focus: "Hot-Swap Standby (<5s failover for active field scouts)",
    directive: "Keep Signal ratchet & residential IP warm in Standby Chamber",
    toolId: "hot_swap_handover",
    toolLabel: "Hot-Swap Handover",
  },
  Warmup: {
    focus: "72h P2P maturation & natural audio/text rhythm calibration",
    directive: "Complete 40 organic turns before Standby promotion",
    toolId: "p2p_warmup_synth",
    toolLabel: "P2P Warmup Synth",
  },
  Newborn: {
    focus: "1:1:1 Identity Triad binding (SIM + Signal Ratchet + Proxy)",
    directive: "Complete Wax Cocoon checklist before Sandbox entry",
    toolId: "triad_key_binder",
    toolLabel: "Triad Key Binder",
  },
};

const STATE_BADGE_META: Record<
  ScoutState,
  { label: string; color: string; bg: string; border: string }
> = {
  ACTIVE_EXTERNAL: {
    label: "IN FIELD",
    color: "#15803d",
    bg: "#dcfce7",
    border: "#86efac",
  },
  STANDBY_READY: {
    label: "STANDBY",
    color: "#1d4ed8",
    bg: "#dbeafe",
    border: "#93c5fd",
  },
  SANDBOX_MATURING: {
    label: "WARMUP",
    color: "#b45309",
    bg: "#fef3c7",
    border: "#fcd34d",
  },
  INCUBATING: {
    label: "COCOON",
    color: "#6d28d9",
    bg: "#ede9fe",
    border: "#c4b5fd",
  },
  QUARANTINED: {
    label: "RECOVERY",
    color: "#b91c1c",
    bg: "#fee2e2",
    border: "#fca5a5",
  },
};

const JITTER_BADGE_META: Record<
  PixelBeeActor["jitter"],
  { label: string; color: string; bg: string }
> = {
  reading: {
    label: "READING",
    color: "#0284c7",
    bg: "#e0f2fe",
  },
  thinking: {
    label: "THINKING...",
    color: "#d97706",
    bg: "#fef3c7",
  },
  composing: {
    label: "COMPOSING▋",
    color: "#16a34a",
    bg: "#dcfce7",
  },
  idle: {
    label: "STANDBY",
    color: "#475569",
    bg: "#f1f5f9",
  },
};

const TOOL_STATUS_STYLE: Record<
  "ACTIVE" | "WARMUP" | "STANDBY" | "LOCKED",
  { color: string; bg: string; border: string }
> = {
  ACTIVE: { color: "#15803d", bg: "#dcfce7", border: "#86efac" },
  WARMUP: { color: "#b45309", bg: "#fef3c7", border: "#fcd34d" },
  STANDBY: { color: "#1d4ed8", bg: "#dbeafe", border: "#93c5fd" },
  LOCKED: { color: "#64748b", bg: "#f1f5f9", border: "#cbd5e1" },
};

function synthesizeLocalProfile(
  bee: PixelBeeActor,
  snapshot: HiveSnapshot
): ScoutProfileResponse {
  const slug = bee.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const seed = Math.abs(h);

  const scoutRec = snapshot.scouts.find(
    (s) =>
      s.scout_id === bee.id ||
      s.scout_id.toLowerCase().includes(slug) ||
      s.persona_json.toLowerCase().includes(slug)
  );

  const defaultMaturity =
    bee.state === "ACTIVE_EXTERNAL" ||
    bee.state === "STANDBY_READY" ||
    bee.state === "QUARANTINED"
      ? 1.0
      : bee.state === "SANDBOX_MATURING"
        ? 0.68
        : 0.25;

  const maturityScore = scoutRec ? scoutRec.maturity_score : defaultMaturity;
  const heatScore = scoutRec
    ? scoutRec.heat_score
    : bee.state === "QUARANTINED"
      ? 0.68
      : bee.state === "ACTIVE_EXTERNAL"
        ? 0.18
        : 0.06;
  const sandboxTurns = scoutRec
    ? scoutRec.sandbox_turns
    : Math.max(4, bee.daysAlive * 6);

  const isIsolated = bee.state !== "INCUBATING";
  const resolvedScoutId = scoutRec?.scout_id ?? bee.id;
  const microvm: ScoutProfileResponse["microvm"] = isIsolated
    ? {
        isolated: true,
        runtime_engine: "LangGraph · ScoutSessionState",
        vm_id: `session-${resolvedScoutId}`,
        vcpu_ram: "AES-256-GCM · PBKDF2-HMAC-SHA256",
        network_namespace: "simulated · waha:default",
        vault_mount: `sqlite://identity_triads/${resolvedScoutId}`,
        status_label: "ISOLATED SESSION",
      }
    : {
        isolated: false,
        runtime_engine: "Honeycomb Wax Cocoon",
        vm_id: `session-${resolvedScoutId}`,
        vcpu_ram: "AES-256-GCM · PBKDF2-HMAC-SHA256",
        network_namespace: "simulated · waha:default",
        vault_mount: `sqlite://identity_triads/${resolvedScoutId}`,
        status_label: "COCOON POD",
      };

  const focusMeta = ROLE_MISSION_FOCUS[bee.role] ?? {
    focus: bee.lastMessage || "End-to-end conversational journey mapping",
    directive: "Coordinate stage assignment via Honeycomb pheromone ledger",
    toolId: "stage_graph_probe",
    toolLabel: `${bee.role} Stage Probe`,
  };

  const mission: ScoutProfileResponse["mission"] = {
    garden_name:
      bee.state === "ACTIVE_EXTERNAL" || bee.state === "SANDBOX_MATURING"
        ? "Sandbox"
        : "Hive Internal",
    access_channel: "WhatsApp Sandbox",
    assigned_stage: bee.activity,
    audit_focus: focusMeta.focus,
    queen_directive: focusMeta.directive,
  };

  const asnChoices = [
    "AS28573 Claro BR",
    "AS26599 Vivo Fiber",
    "AS8167 Oi Velox",
    "AS26615 TIM Brasil",
  ];
  const proxyAsn = asnChoices[seed % asnChoices.length];
  const maskedWaId = `+55 11 98***-${1000 + (seed % 8999)} (1:1 Bound)`;
  const maskedIp = `${177 + (seed % 23)}.${20 + (seed % 180)}.***.${10 + (seed % 230)}`;
  const ratchetSteps = Math.max(12, sandboxTurns * 3 + (seed % 29));

  const identity: ScoutProfileResponse["identity"] = {
    masked_wa_id: maskedWaId,
    proxy_asn: proxyAsn,
    masked_ip: maskedIp,
    ratchet_step_count: ratchetSteps,
    llm_engine:
      bee.state === "ACTIVE_EXTERNAL" || bee.state === "STANDBY_READY"
        ? "gemini-3.8-flash"
        : "gemini-3.5-flash-lite",
    state_graph: "LangGraph · ScoutSessionState",
    persona_style: `${bee.role} Specialist · Native PT-BR (SP)`,
  };

  const toolActiveState: "ACTIVE" | "WARMUP" | "STANDBY" | "LOCKED" =
    bee.state === "ACTIVE_EXTERNAL"
      ? "ACTIVE"
      : bee.state === "SANDBOX_MATURING"
        ? "WARMUP"
        : bee.state === "STANDBY_READY"
          ? "STANDBY"
          : "LOCKED";

  const tools: ScoutProfileResponse["tools"] = [
    {
      tool_id: "waha_wa_bridge",
      label: "WAHA Session",
      status: bee.state === "INCUBATING" ? "LOCKED" : toolActiveState,
      description: "WAHA (WhatsApp HTTP API) session tunnel",
    },
    {
      tool_id: "human_jitter_engine",
      label: "Human Jitter",
      status: bee.state === "INCUBATING" ? "STANDBY" : "ACTIVE",
      description: "Log-normal reading, thinking & typing cadence",
    },
    {
      tool_id: "voice_ptt_synth",
      label: "Voice PTT",
      status:
        bee.state === "ACTIVE_EXTERNAL" || bee.state === "SANDBOX_MATURING"
          ? "ACTIVE"
          : "STANDBY",
      description: "Organic OGG/Opus voice note synthesizer",
    },
    {
      tool_id: "honeycomb_pheromone_writer",
      label: "Honeycomb Ledger",
      status: "ACTIVE",
      description: "Stigmergic SQLite WAL route & turn telemetry writer",
    },
    {
      tool_id: focusMeta.toolId,
      label: focusMeta.toolLabel,
      status: toolActiveState,
      description: focusMeta.focus,
    },
  ];

  const realTurns = (snapshot?.recent_turns ?? []).filter(
    (t) =>
      t.scout_id === resolvedScoutId ||
      t.scout_id.toLowerCase() === bee.name.toLowerCase()
  );
  const realWorkLogs = (snapshot?.work_log ?? []).filter(
    (w) =>
      String(w.metadata?.scout_id ?? "") === resolvedScoutId ||
      w.message.toLowerCase().includes(bee.name.toLowerCase())
  );

  const logs: ScoutLogEvent[] = [
    ...realTurns.map((t) => ({
      id: t.turn_id,
      timestamp:
        t.timestamp && t.timestamp.length >= 19
          ? t.timestamp.slice(11, 19)
          : t.timestamp || "—",
      category: "TURN" as const,
      stage_label: bee.activity,
      prompt_or_action: `Sent: "${t.prompt_sent}"`,
      response_or_detail: `Reply (${t.raw_rtt_ms}ms): "${t.response_received}"`,
    })),
    ...realWorkLogs.map((w) => ({
      id: w.log_id,
      timestamp:
        w.timestamp && w.timestamp.length >= 19
          ? w.timestamp.slice(11, 19)
          : w.timestamp || "—",
      category: "STATE" as const,
      stage_label: STATE_BADGE_META[bee.state].label,
      prompt_or_action: `${w.actor}: ${w.message}`,
      response_or_detail: focusMeta.directive,
    })),
  ];

  return {
    scout_id: scoutRec?.scout_id ?? bee.id,
    display_name: bee.name,
    role: bee.role,
    active_task_badge: bee.activeTaskBadge ?? `${bee.state === "ACTIVE_EXTERNAL" ? "1/2 Pioneer" : "Standby"} · ${bee.activity}`,
    active_task_detail: bee.activeTaskDetail ?? focusMeta.directive,
    active_front_id: bee.activeFrontId ?? bee.flowerId,
    handoff_from_scout: bee.handoffFromScout ?? null,
    state: bee.state,
    room_id: scoutRec?.room_id ?? "SANDBOX_GARDEN",
    day_age: bee.daysAlive,
    maturity_score: maturityScore,
    heat_score: heatScore,
    sandbox_turns: sandboxTurns,
    microvm,
    mission,
    identity,
    tools,
    logs,
  };
}

export const ScoutProfileModal: React.FC<ScoutProfileModalProps> = ({
  bee,
  snapshot,
  checklist,
  onClose,
  onFetchProfile,
  onTransitionState,
  onToggleChecklist,
}) => {
  const fallbackProfile = useMemo(
    () => synthesizeLocalProfile(bee, snapshot),
    [bee, snapshot]
  );

  const [remoteProfile, setRemoteProfile] =
    useState<ScoutProfileResponse | null>(null);
  const [logFilter, setLogFilter] = useState<
    "ALL" | "TURN" | "VAULT" | "STATE"
  >("ALL");
  const [busyTransition, setBusyTransition] = useState<boolean>(false);

  // Per-Scout WAHA WhatsApp QR Authentication state
  const [wahaStatus, setWahaStatus] = useState<{
    status: string;
    waha_online: boolean;
    waha_url: string;
    waha_session: string;
    wa_number?: string | null;
    push_name?: string | null;
    qr_data_url?: string | null;
    last_error?: string | null;
  } | null>(null);
  const [wahaUrlInput, setWahaUrlInput] = useState<string>(
    "http://localhost:3001"
  );
  const [wahaSessionInput, setWahaSessionInput] = useState<string>("");
  const [showWahaAdvanced, setShowWahaAdvanced] = useState<boolean>(false);
  const [busyWahaConnect, setBusyWahaConnect] = useState<boolean>(false);
  const [busyQuickLuTest, setBusyQuickLuTest] = useState<boolean>(false);
  const [quickLuReply, setQuickLuReply] = useState<{
    ok: boolean;
    mode: string;
    prompt_sent: string;
    response_received: string;
    raw_rtt_ms: number;
    trace_id?: string | null;
    trace_url?: string | null;
    error?: string | null;
  } | null>(null);

  const fetchScoutWahaStatus = async () => {
    try {
      const res = await fetch(
        `/api/onboarding/whatsapp/${encodeURIComponent(bee.id)}/status`
      );
      if (!res.ok) return;
      const data = await res.json();
      setWahaStatus(data);
      if (data.waha_url && !showWahaAdvanced) {
        setWahaUrlInput(data.waha_url);
      }
      if (data.waha_session && !showWahaAdvanced) {
        setWahaSessionInput(data.waha_session);
      }
    } catch {
      // Ignore offline error
    }
  };

  useEffect(() => {
    let cancelled = false;
    void onFetchProfile(bee.id).then((res) => {
      if (!cancelled && res) {
        setRemoteProfile(res);
      }
    });
    void fetchScoutWahaStatus();
    return () => {
      cancelled = true;
    };
  }, [bee.id, bee.state, onFetchProfile]);

  useEffect(() => {
    if (
      wahaStatus?.status !== "QR_READY" &&
      wahaStatus?.status !== "CONNECTING"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetchScoutWahaStatus();
      void onFetchProfile(bee.id).then((res) => {
        if (res) setRemoteProfile(res);
      });
    }, 2500);
    return () => window.clearInterval(timer);
  }, [bee.id, wahaStatus?.status, onFetchProfile]);

  const handleConnectScoutWahaQr = async (resetSession = false) => {
    setBusyWahaConnect(true);
    try {
      const res = await fetch(
        `/api/onboarding/whatsapp/${encodeURIComponent(bee.id)}/connect`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reset: resetSession,
            waha_url: wahaUrlInput.trim() || "http://localhost:3001",
            waha_session: wahaSessionInput.trim() || undefined,
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        setWahaStatus((prev) => ({
          status: data.status ?? "CONNECTING",
          waha_online: data.status !== "WAHA_OFFLINE",
          waha_url:
            data.waha_url ?? prev?.waha_url ?? "http://localhost:3001",
          waha_session: data.waha_session ?? prev?.waha_session ?? "default",
          wa_number: data.wa_number ?? null,
          push_name: data.push_name ?? null,
          qr_data_url: data.qr_data_url ?? null,
          last_error: data.error ?? null,
        }));
      }
      await fetchScoutWahaStatus();
      const refreshed = await onFetchProfile(bee.id);
      if (refreshed) setRemoteProfile(refreshed);
    } finally {
      setBusyWahaConnect(false);
    }
  };

  const handleDisconnectScoutWahaQr = async () => {
    setBusyWahaConnect(true);
    try {
      await fetch(
        `/api/onboarding/whatsapp/${encodeURIComponent(bee.id)}/disconnect`,
        { method: "POST" }
      );
      await fetchScoutWahaStatus();
      const refreshed = await onFetchProfile(bee.id);
      if (refreshed) setRemoteProfile(refreshed);
    } finally {
      setBusyWahaConnect(false);
    }
  };

  const handleQuickTestLuFromScout = async () => {
    setBusyQuickLuTest(true);
    setQuickLuReply(null);
    try {
      const res = await fetch("/api/onboarding/test-lu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scout_id: bee.id,
          custom_message: "",
        }),
      });
      const data = await res.json();
      setQuickLuReply(data);
      const refreshed = await onFetchProfile(bee.id);
      if (refreshed) setRemoteProfile(refreshed);
    } catch (err) {
      setQuickLuReply({
        ok: false,
        mode: "ERROR",
        prompt_sent: "",
        response_received: "",
        raw_rtt_ms: 0,
        error: String(err),
      });
    } finally {
      setBusyQuickLuTest(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  const profile: ScoutProfileResponse = useMemo(() => {
    if (!remoteProfile) return fallbackProfile;
    return {
      ...fallbackProfile,
      ...remoteProfile,
      state: bee.state,
      day_age: remoteProfile.day_age ?? bee.daysAlive,
      maturity_score:
        remoteProfile.maturity_score ?? fallbackProfile.maturity_score,
      heat_score: remoteProfile.heat_score ?? fallbackProfile.heat_score,
      microvm: {
        ...fallbackProfile.microvm,
        ...(remoteProfile.microvm ?? {}),
      },
      mission: {
        ...fallbackProfile.mission,
        ...(remoteProfile.mission ?? {}),
        assigned_stage:
          bee.activity ||
          remoteProfile.mission?.assigned_stage ||
          fallbackProfile.mission.assigned_stage,
      },
      identity: {
        ...fallbackProfile.identity,
        ...(remoteProfile.identity ?? {}),
      },
      tools:
        Array.isArray(remoteProfile.tools) && remoteProfile.tools.length > 0
          ? remoteProfile.tools.map((t, idx) => ({
              ...(fallbackProfile.tools[idx] ?? fallbackProfile.tools[0]),
              ...t,
              tool_id: t.tool_id ?? `tool-${idx}`,
              description: t.description ?? "",
            }))
          : fallbackProfile.tools,
      logs:
        Array.isArray(remoteProfile.logs) && remoteProfile.logs.length > 0
          ? remoteProfile.logs.map((l, idx) => ({
              id: l.id ?? `log-${idx}`,
              timestamp: l.timestamp ?? "17:40:00",
              category: l.category ?? "TURN",
              stage_label: l.stage_label ?? bee.activity,
              prompt_or_action: l.prompt_or_action ?? "",
              response_or_detail: l.response_or_detail ?? "",
            }))
          : fallbackProfile.logs,
    };
  }, [remoteProfile, fallbackProfile, bee.state, bee.activity, bee.daysAlive]);

  const stateBadge = STATE_BADGE_META[bee.state] ?? STATE_BADGE_META.STANDBY_READY;
  const jitterBadge = JITTER_BADGE_META[bee.jitter] ?? JITTER_BADGE_META.idle;

  const filteredLogs = useMemo(() => {
    if (logFilter === "ALL") return profile.logs;
    if (logFilter === "VAULT") {
      return profile.logs.filter(
        (item) => item.category === "VAULT" || item.category === "VM"
      );
    }
    return profile.logs.filter((item) => item.category === logFilter);
  }, [profile.logs, logFilter]);

  const maturityPct = Math.round(profile.maturity_score * 100);
  const heatPct = Math.round(profile.heat_score * 100);

  const handleTransition = async (targetState: ScoutState) => {
    setBusyTransition(true);
    try {
      await onTransitionState(bee.id, targetState);
      const refreshed = await onFetchProfile(bee.id);
      if (refreshed) setRemoteProfile(refreshed);
    } finally {
      setBusyTransition(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scout-profile-modal-title"
      aria-label={`${bee.name} Scout Profile`}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(18, 22, 19, 0.56)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 780,
          maxHeight: "90vh",
          overflowY: "auto",
          background: "#FCFBF7",
          border: "1px solid #E4E2DA",
          borderRadius: 18,
          boxShadow: "0 24px 64px rgba(18, 22, 19, 0.24)",
          padding: "22px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 18,
          color: "#181C19",
        }}
      >
        {/* TIER 1: HEADER & LIVE PIXEL HABITAT */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "250px 1fr",
            gap: 18,
            alignItems: "center",
            paddingBottom: 16,
            borderBottom: "1px solid #EAE8E0",
          }}
        >
          <BeeHabitatMiniCanvas bee={bee} />

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
              }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <h2
                    id="scout-profile-modal-title"
                    style={{
                      margin: 0,
                      fontSize: 21,
                      fontWeight: 700,
                      letterSpacing: "-0.02em",
                      color: "#181C19",
                    }}
                  >
                    {bee.name} · {profile.active_task_badge || bee.activeTaskBadge || bee.role}
                  </h2>
                  {(profile.handoff_from_scout || bee.handoffFromScout) && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        fontFamily: "'JetBrains Mono', monospace",
                        padding: "3px 9px",
                        borderRadius: 999,
                        color: "#7C3AED",
                        background: "rgba(124, 58, 237, 0.10)",
                        border: "1px solid rgba(124, 58, 237, 0.28)",
                      }}
                    >
                      Handoff ← {profile.handoff_from_scout || bee.handoffFromScout}
                    </span>
                  )}
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "3px 9px",
                      borderRadius: 999,
                      color: stateBadge.color,
                      background: stateBadge.bg,
                      border: `1px solid ${stateBadge.border}`,
                    }}
                  >
                    {stateBadge.label}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: "'JetBrains Mono', monospace",
                      padding: "3px 9px",
                      borderRadius: 999,
                      color: jitterBadge.color,
                      background: jitterBadge.bg,
                    }}
                  >
                    {jitterBadge.label}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "#636B64",
                    marginTop: 4,
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  ID: {profile.scout_id} · Room: {profile.room_id}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                style={{
                  background: "#F4F2EC",
                  border: "1px solid #E4E2DA",
                  borderRadius: 8,
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#181C19",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>

            {/* Vitals Strip + MicroVM Quick Badge */}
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
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 8,
                  background: profile.microvm.isolated ? "#ECFDF5" : "#F5F3FF",
                  color: profile.microvm.isolated ? "#047857" : "#6D28D9",
                  border: profile.microvm.isolated
                    ? "1px solid #A7F3D0"
                    : "1px solid #DDD6FE",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.microvm.status_label} · {profile.microvm.vm_id}
              </span>

              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 8,
                  background: "#F4F2EC",
                  color: "#434A44",
                }}
              >
                Day {profile.day_age}
              </span>

              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 8,
                  background: "#F4F2EC",
                  color: "#15803d",
                }}
              >
                Maturity {maturityPct}%
              </span>

              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 8,
                  background: heatPct >= 50 ? "#FEF2F2" : "#F4F2EC",
                  color: heatPct >= 50 ? "#B91C1C" : "#434A44",
                }}
              >
                Heat {heatPct}%
              </span>
            </div>
          </div>
        </div>

        {/* TIER 1.5: PER-AGENT WAHA WHATSAPP SESSION & QR AUTHENTICATION */}
        <div
          style={{
            background: "#FFFFFF",
            border:
              wahaStatus?.status === "CONNECTED"
                ? "1.5px solid #007A53"
                : "1px solid #E4E2DA",
            borderRadius: 12,
            padding: "14px 16px",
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
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    color: "#181C19",
                  }}
                >
                  WhatsApp Session
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background:
                      wahaStatus?.status === "CONNECTED"
                        ? "#DCFCE7"
                        : wahaStatus?.status === "QR_READY"
                        ? "#FEF3C7"
                        : "#F1F5F9",
                    color:
                      wahaStatus?.status === "CONNECTED"
                        ? "#15803D"
                        : wahaStatus?.status === "QR_READY"
                        ? "#B45309"
                        : "#475569",
                  }}
                >
                  {wahaStatus?.status ?? "DISCONNECTED"}
                </span>
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "#636B64",
                  marginTop: 2,
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                Endpoint: {wahaStatus?.waha_url ?? wahaUrlInput} · Session:{" "}
                {wahaStatus?.waha_session || "default"}
                {wahaStatus?.wa_number
                  ? ` · Bound Number: +${wahaStatus.wa_number}`
                  : ""}
                {wahaStatus?.push_name ? ` (${wahaStatus.push_name})` : ""}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={() => setShowWahaAdvanced((prev) => !prev)}
                style={{
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: "1px solid #E4E2DA",
                  background: "#FAF9F5",
                  color: "#434A44",
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {showWahaAdvanced ? "Hide WAHA Config" : "WAHA URL / Session"}
              </button>

              {wahaStatus?.status !== "CONNECTED" ? (
                <button
                  type="button"
                  onClick={() => void handleConnectScoutWahaQr(false)}
                  disabled={busyWahaConnect}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 8,
                    border: "1px solid rgba(0, 122, 83, 0.35)",
                    background: "#007A53",
                    color: "#FFFFFF",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {busyWahaConnect
                    ? "Requesting WAHA QR..."
                    : wahaStatus?.status === "QR_READY"
                    ? "Refresh QR Code"
                    : "Authenticate WhatsApp via QR"}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleQuickTestLuFromScout()}
                    disabled={busyQuickLuTest}
                    style={{
                      padding: "7px 12px",
                      borderRadius: 8,
                      border: "1px solid rgba(0, 122, 83, 0.35)",
                      background: "rgba(0, 122, 83, 0.1)",
                      color: "#005A3C",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {busyQuickLuTest
                      ? "Sending Test..."
                      : "Send Test Message to Target"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectScoutWahaQr()}
                    disabled={busyWahaConnect}
                    style={{
                      padding: "7px 10px",
                      borderRadius: 8,
                      border: "1px solid #E4E2DA",
                      background: "#FAF9F5",
                      color: "#636B64",
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Disconnect
                  </button>
                </>
              )}
            </div>
          </div>

          {showWahaAdvanced && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr auto",
                gap: 10,
                alignItems: "end",
                padding: "10px 12px",
                background: "#FAF9F5",
                borderRadius: 10,
                border: "1px solid #E4E2DA",
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#434A44",
                    marginBottom: 4,
                  }}
                >
                  WAHA Container URL (for this Scout)
                </label>
                <input
                  type="text"
                  value={wahaUrlInput}
                  onChange={(e) => setWahaUrlInput(e.target.value)}
                  placeholder="http://localhost:3001"
                  style={{
                    width: "100%",
                    padding: "6px 9px",
                    borderRadius: 6,
                    border: "1px solid #D6D3C9",
                    fontSize: 12,
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                />
              </div>
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#434A44",
                    marginBottom: 4,
                  }}
                >
                  WAHA Session Name (&apos;default&apos; on WAHA Core)
                </label>
                <input
                  type="text"
                  value={wahaSessionInput}
                  onChange={(e) => setWahaSessionInput(e.target.value)}
                  placeholder="default or scout-01"
                  style={{
                    width: "100%",
                    padding: "6px 9px",
                    borderRadius: 6,
                    border: "1px solid #D6D3C9",
                    fontSize: 12,
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => void handleConnectScoutWahaQr(true)}
                disabled={busyWahaConnect}
                style={{
                  padding: "7px 12px",
                  borderRadius: 6,
                  border: "1px solid #D6D3C9",
                  background: "#FFFFFF",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Save & Reset QR
              </button>
            </div>
          )}

          {wahaStatus?.qr_data_url && wahaStatus.status !== "CONNECTED" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: 12,
                borderRadius: 10,
                background: "#FAF9F5",
                border: "1px solid #E4E2DA",
              }}
            >
              <img
                src={wahaStatus.qr_data_url}
                alt={`WAHA WhatsApp QR Code for ${bee.name}`}
                style={{
                  width: 164,
                  height: 164,
                  borderRadius: 8,
                  border: "1px solid #E4E2DA",
                  background: "#FFFFFF",
                }}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: "#181C19" }}>
                  Scan QR Code to Pair {bee.name}&apos;s WhatsApp Number
                </div>
                <div style={{ fontSize: 12, color: "#434A44", lineHeight: 1.45 }}>
                  1. Open WhatsApp on the phone dedicated to{" "}
                  <strong>{bee.name}</strong>.<br />
                  2. Tap <strong>Settings &rarr; Linked Devices &rarr; Link a Device</strong>.<br />
                  3. Point the camera at this QR code. Status updates automatically
                  to <strong>CONNECTED</strong> once paired.
                </div>
              </div>
            </div>
          )}

          {wahaStatus?.last_error && (
            <div
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(220, 38, 38, 0.07)",
                border: "1px solid rgba(220, 38, 38, 0.25)",
                color: "#991B1B",
                fontSize: 11.5,
              }}
            >
              {wahaStatus.last_error}
            </div>
          )}

          {quickLuReply && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: quickLuReply.ok
                  ? "rgba(0, 122, 83, 0.07)"
                  : "rgba(220, 38, 38, 0.07)",
                border: quickLuReply.ok
                  ? "1px solid rgba(0, 122, 83, 0.28)"
                  : "1px solid rgba(220, 38, 38, 0.25)",
                fontSize: 12,
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  color: quickLuReply.ok ? "#005A3C" : "#991B1B",
                }}
              >
                {quickLuReply.ok
                  ? `Target Channel Replied (${quickLuReply.mode} · ${quickLuReply.raw_rtt_ms}ms)`
                  : `Test Failed (${quickLuReply.mode})`}
              </div>
              {quickLuReply.prompt_sent && (
                <div>
                  <strong>{bee.name}:</strong> &ldquo;{quickLuReply.prompt_sent}&rdquo;
                </div>
              )}
              {quickLuReply.response_received && (
                <div>
                  <strong>Target Channel:</strong> {quickLuReply.response_received}
                </div>
              )}
              {quickLuReply.trace_url && (
                <div style={{ marginTop: 2 }}>
                  <a
                    href={quickLuReply.trace_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) =>
                      handleLangfuseLinkClick(e, quickLuReply.trace_url)
                    }
                    style={{
                      fontSize: 11,
                      color: "#005A3C",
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
              {quickLuReply.error && (
                <div style={{ color: "#991B1B" }}>{quickLuReply.error}</div>
              )}
            </div>
          )}
        </div>

        {/* TIER 2: MICROVM RUNTIME & ACTIVE MISSION (2-Column Grid) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: 14,
          }}
        >
          {/* Left Card: Session Runtime */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E4E2DA",
              borderRadius: 12,
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#181C19",
                }}
              >
                Session Runtime
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: profile.microvm.isolated ? "#DCFCE7" : "#EDE9FE",
                  color: profile.microvm.isolated ? "#15803D" : "#6D28D9",
                }}
              >
                {profile.microvm.isolated ? "ISOLATED" : "COCOON"}
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "112px 1fr",
                rowGap: 6,
                columnGap: 8,
                fontSize: 12,
              }}
            >
              <span style={{ color: "#636B64" }}>State Graph</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#181C19",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.microvm.runtime_engine}
              </span>

              <span style={{ color: "#636B64" }}>Session ID</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#181C19",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.microvm.vm_id}
              </span>

              <span style={{ color: "#636B64" }}>Vault Cipher</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#181C19",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.microvm.vcpu_ram}
              </span>

              <span style={{ color: "#636B64" }}>Transport Mode</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#0284c7",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.microvm.network_namespace}
              </span>

              <span style={{ color: "#636B64" }}>Triad Record</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#434A44",
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 11,
                }}
              >
                {profile.microvm.vault_mount}
              </span>
            </div>
          </div>

          {/* Right Card: Active Mission */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E4E2DA",
              borderRadius: 12,
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#181C19",
                }}
              >
                Active Mission
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "#F4F2EC",
                  color: "#181C19",
                }}
              >
                {profile.mission.assigned_stage}
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "96px 1fr",
                rowGap: 6,
                columnGap: 8,
                fontSize: 12,
              }}
            >
              <span style={{ color: "#636B64" }}>Garden</span>
              <span style={{ fontWeight: 600, color: "#181C19" }}>
                {profile.mission.garden_name} · {profile.mission.access_channel}
              </span>

              <span style={{ color: "#636B64" }}>Stage</span>
              <span style={{ fontWeight: 600, color: "#15803d" }}>
                {profile.mission.assigned_stage}
              </span>

              <span style={{ color: "#636B64" }}>Audit Focus</span>
              <span style={{ color: "#181C19", lineHeight: 1.35 }}>
                {profile.mission.audit_focus}
              </span>

              <span style={{ color: "#636B64" }}>Queen Rule</span>
              <span style={{ color: "#434A44", lineHeight: 1.35 }}>
                {profile.mission.queen_directive}
              </span>
            </div>
          </div>
        </div>

        {/* TIER 3: AGENT SPEC & BOUND TOOLS */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: 14,
          }}
        >
          {/* Left Card: Agent Spec (How It Is Built + 1:1:1 Identity Triad) */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E4E2DA",
              borderRadius: 12,
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#181C19",
                }}
              >
                Agent Spec
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "#F4F2EC",
                  color: "#434A44",
                }}
              >
                1:1:1 TRIAD
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "112px 1fr",
                rowGap: 6,
                columnGap: 8,
                fontSize: 12,
              }}
            >
              <span style={{ color: "#636B64" }}>LLM Engine</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#181C19",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.identity.llm_engine}
              </span>

              <span style={{ color: "#636B64" }}>State Graph</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#181C19",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.identity.state_graph}
              </span>

              <span style={{ color: "#636B64" }}>Persona</span>
              <span style={{ fontWeight: 600, color: "#181C19" }}>
                {profile.identity.persona_style}
              </span>

              <span style={{ color: "#636B64" }}>WhatsApp ID</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#181C19",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.identity.masked_wa_id}
              </span>

              <span style={{ color: "#636B64" }}>Signal Ratchet</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#15803d",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {profile.identity.ratchet_step_count} steps (Fernet AES)
              </span>

              <span style={{ color: "#636B64" }}>Residential IP</span>
              <span
                style={{
                  fontWeight: 600,
                  color: "#181C19",
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 11,
                }}
              >
                {profile.identity.proxy_asn} · {profile.identity.masked_ip}
              </span>
            </div>

            {checklist && checklist.length > 0 && (
              <div
                style={{
                  marginTop: 6,
                  paddingTop: 10,
                  borderTop: "1px solid #EAE8E0",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#181C19",
                  }}
                >
                  Phase Checklist
                </span>
                {checklist.map((item) => (
                  <label
                    key={item.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12,
                      color: item.done ? "#636B64" : "#181C19",
                      cursor: onToggleChecklist ? "pointer" : "default",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => {
                        if (onToggleChecklist) {
                          void onToggleChecklist(bee.id, item.id);
                        }
                      }}
                      style={{ accentColor: "#15803d", cursor: "pointer" }}
                    />
                    <span
                      style={{
                        textDecoration: item.done ? "line-through" : "none",
                      }}
                    >
                      {item.label}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Right Card: Bound Tools */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E4E2DA",
              borderRadius: 12,
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#181C19",
                }}
              >
                Bound Tools
              </span>
              <span
                style={{
                  fontSize: 11,
                  color: "#636B64",
                  fontWeight: 600,
                }}
              >
                {profile.tools.filter((t) => t.status === "ACTIVE").length}/
                {profile.tools.length} Active
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {profile.tools.map((tool) => {
                const badge = TOOL_STATUS_STYLE[tool.status];
                return (
                  <div
                    key={tool.tool_id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: "7px 10px",
                      borderRadius: 8,
                      background: "#FCFBF7",
                      border: "1px solid #EAE8E0",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#181C19",
                        }}
                      >
                        {tool.label}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#636B64",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {tool.description}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: 999,
                        color: badge.color,
                        background: badge.bg,
                        border: `1px solid ${badge.border}`,
                        flexShrink: 0,
                      }}
                    >
                      {tool.status}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* TIER 4: SCOUT LOG & FOOTER ACTIONS */}
        <div
          style={{
            background: "#FFFFFF",
            border: "1px solid #E4E2DA",
            borderRadius: 12,
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: "#181C19",
              }}
            >
              Scout Log
            </span>

            <div style={{ display: "flex", gap: 6 }}>
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "TURN", label: "Turns" },
                  { id: "VAULT", label: "Vault" },
                  { id: "STATE", label: "State" },
                ] as const
              ).map((tab) => {
                const active = logFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLogFilter(tab.id)}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "4px 10px",
                      borderRadius: 999,
                      border: active
                        ? "1px solid #15803d"
                        : "1px solid #E4E2DA",
                      background: active ? "#DCFCE7" : "#FCFBF7",
                      color: active ? "#15803d" : "#636B64",
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              maxHeight: 200,
              overflowY: "auto",
            }}
          >
            {filteredLogs.length === 0 ? (
              <div
                style={{
                  padding: "16px 14px",
                  borderRadius: 10,
                  background: "#FCFBF7",
                  border: "1px dashed #D6D3C9",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#181C19",
                  }}
                >
                  No {logFilter === "ALL" ? "" : `${logFilter.toLowerCase()} `}telemetry recorded for {bee.name} yet
                </div>
                <div style={{ fontSize: 11.5, color: "#636B64", lineHeight: 1.45 }}>
                  <strong>Current state:</strong> {bee.name} is in{" "}
                  <strong>{STATE_BADGE_META[bee.state].label}</strong> with 0 recorded{" "}
                  {logFilter === "TURN" ? "conversational turns" : "events"} in this category.{" "}
                  <strong>Next step:</strong> Advance this Scout to{" "}
                  <em>Standby → In Field</em> and run a Garden Handshake Probe to capture live RTT latency and bot replies here.
                </div>
              </div>
            ) : (
              filteredLogs.map((entry) => {
                const catColor =
                  entry.category === "TURN"
                    ? "#15803d"
                    : entry.category === "VAULT" || entry.category === "VM"
                      ? "#0284c7"
                      : "#b45309";
                const catBg =
                  entry.category === "TURN"
                    ? "#dcfce7"
                    : entry.category === "VAULT" || entry.category === "VM"
                      ? "#e0f2fe"
                      : "#fef3c7";
                return (
                  <div
                    key={entry.id}
                    style={{
                      padding: "9px 12px",
                      borderRadius: 8,
                      background: "#FCFBF7",
                      border: "1px solid #EAE8E0",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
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
                      <div
                        style={{ display: "flex", alignItems: "center", gap: 6 }}
                      >
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "2px 6px",
                            borderRadius: 6,
                            color: catColor,
                            background: catBg,
                            fontFamily: "'JetBrains Mono', monospace",
                          }}
                        >
                          {entry.category}
                        </span>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: "#181C19",
                          }}
                        >
                          {entry.stage_label}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          color: "#636B64",
                          fontFamily: "'JetBrains Mono', monospace",
                        }}
                      >
                        {entry.timestamp}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        color: "#181C19",
                        fontWeight: 500,
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                      }}
                    >
                      {entry.prompt_or_action}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "#636B64",
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                      }}
                    >
                      {entry.response_or_detail}
                    </div>
                    {entry.trace_url && (
                      <div style={{ marginTop: 2 }}>
                        <a
                          href={entry.trace_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) =>
                            handleLangfuseLinkClick(e, entry.trace_url)
                          }
                          style={{
                            fontSize: 11,
                            color: "#15803d",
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
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* FOOTER LIFECYCLE CONTROLS */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            paddingTop: 6,
            borderTop: "1px solid #EAE8E0",
          }}
        >
          <div style={{ fontSize: 12, color: "#636B64" }}>
            Click any lifecycle action to reassign {bee.name} in real time
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {bee.state !== "STANDBY_READY" && (
              <button
                type="button"
                disabled={busyTransition}
                onClick={() => void handleTransition("STANDBY_READY")}
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "7px 12px",
                  borderRadius: 8,
                  border: "1px solid #93c5fd",
                  background: "#dbeafe",
                  color: "#1d4ed8",
                  cursor: "pointer",
                }}
              >
                To Standby →
              </button>
            )}

            {bee.state !== "ACTIVE_EXTERNAL" && (
              <button
                type="button"
                disabled={busyTransition}
                onClick={() => void handleTransition("ACTIVE_EXTERNAL")}
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "7px 12px",
                  borderRadius: 8,
                  border: "1px solid #86efac",
                  background: "#dcfce7",
                  color: "#15803d",
                  cursor: "pointer",
                }}
              >
                To Garden →
              </button>
            )}

            {bee.state !== "QUARANTINED" && (
              <button
                type="button"
                disabled={busyTransition}
                onClick={() => void handleTransition("QUARANTINED")}
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "7px 12px",
                  borderRadius: 8,
                  border: "1px solid #fca5a5",
                  background: "#fee2e2",
                  color: "#b91c1c",
                  cursor: "pointer",
                }}
              >
                Recovery →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
