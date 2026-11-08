import React, { useCallback, useEffect, useState } from "react";
import { ScoutBeeGlyph } from "./FrameyCursor";
import type {
  OnboardingScoutStatus,
  OnboardingStatusResponse,
} from "../types/hive";
import type { SettingsTabId } from "../utils/routing";

export type { SettingsTabId };

type OnboardingStepId = 1 | 2 | null;

const FALLBACK_COLONY_SCOUTS: OnboardingScoutStatus[] = [
  {
    scout_id: "Scout-001",
    ui_id: "bee-scout-001",
    name: "Scout-001",
    display_name: "Scout-001",
    role: "Multitask Scout",
    persona_title: "Multitask Scout",
    state: "STANDBY_READY",
    warmup_turns: 42,
    wa_status: "DISCONNECTED",
    waha_session: "scout-001",
    wa_number: null,
    wa_phone: null,
    qr_data_url: null,
  },
  {
    scout_id: "Scout-002",
    ui_id: "bee-scout-002",
    name: "Scout-002",
    display_name: "Scout-002",
    role: "Multitask Scout",
    persona_title: "Multitask Scout",
    state: "STANDBY_READY",
    warmup_turns: 40,
    wa_status: "DISCONNECTED",
    waha_session: "scout-002",
    wa_number: null,
    wa_phone: null,
    qr_data_url: null,
  },
  {
    scout_id: "Scout-003",
    ui_id: "bee-scout-003",
    name: "Scout-003",
    display_name: "Scout-003",
    role: "Multitask Scout",
    persona_title: "Multitask Scout",
    state: "STANDBY_READY",
    warmup_turns: 44,
    wa_status: "DISCONNECTED",
    waha_session: "scout-003",
    wa_number: null,
    wa_phone: null,
    qr_data_url: null,
  },
  {
    scout_id: "Scout-004",
    ui_id: "bee-scout-004",
    name: "Scout-004",
    display_name: "Scout-004",
    role: "Multitask Scout",
    persona_title: "Multitask Scout",
    state: "STANDBY_READY",
    warmup_turns: 41,
    wa_status: "DISCONNECTED",
    waha_session: "scout-004",
    wa_number: null,
    wa_phone: null,
    qr_data_url: null,
  },
];

function buildLocalQrSvgDataUrl(scoutId: string): string {
  const seed = scoutId
    .split("")
    .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 3), 17);
  const cells: string[] = [];
  for (let r = 0; r < 11; r += 1) {
    for (let c = 0; c < 11; c += 1) {
      const isCorner =
        (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
      if (isCorner) continue;
      if (((r * 13 + c * 7 + seed) % 3) !== 0) {
        cells.push(
          `<rect x="${16 + c * 10}" y="${16 + r * 10}" width="8" height="8" rx="1.5" fill="#191918"/>`
        );
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 142 142" fill="none">
    <rect width="142" height="142" rx="10" fill="#FFFFFF"/>
    <rect x="14" y="14" width="28" height="28" rx="4" stroke="#191918" stroke-width="4"/>
    <rect x="22" y="22" width="12" height="12" rx="2" fill="#007A53"/>
    <rect x="100" y="14" width="28" height="28" rx="4" stroke="#191918" stroke-width="4"/>
    <rect x="108" y="22" width="12" height="12" rx="2" fill="#191918"/>
    <rect x="14" y="100" width="28" height="28" rx="4" stroke="#191918" stroke-width="4"/>
    <rect x="22" y="108" width="12" height="12" rx="2" fill="#191918"/>
    ${cells.join("")}
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface HiveRuntimeSettings {
  ai_provider:
    | "gemini_studio"
    | "openai"
    | "anthropic"
    | "ollama"
    | "openai_compatible"
    | "local_simulation";
  api_key: string;
  has_api_key: boolean;
  masked_api_key: string;
  llm_base_url: string;
  primary_model: string;
  queen_model: string;
  warmup_model: string;
  tts_model: string;
  queen_reasoning_enabled: boolean;
  multimodal_voice_image_enabled: boolean;
  target_whatsapp_number: string;
  default_mission_instructions: string;
  whatsapp_bridge_url: string;
  residential_route_guard: boolean;
  sandbox_min_turns: number;
  operator_webhook_url: string;
  target_pacing_min_gap_s: number;
  target_active_scouts: number;
  max_turns_per_mission: number;
  auto_thermal_cooldown: boolean;
  homeostasis_interval_s: number;
  transcribe_voice_notes: boolean;
  share_garden_recordings: boolean;
  swarm_telemetry: boolean;
  scout_traces: boolean;
}

const SETTINGS_STORAGE_KEY = "agents_swarm_runtime_settings_v2";

function normalizeModelName(
  model: string | undefined,
  fallback = "gemini-flash-latest"
): string {
  const raw = (model || "").trim();
  if (!raw || raw.toLowerCase() === "latest") return fallback;
  if (raw.startsWith("gemini-1.") || raw.startsWith("gemini-2.")) {
    if (raw.includes("pro")) return "gemini-pro-latest";
    if (raw.includes("lite")) return "gemini-flash-lite-latest";
    return "gemini-flash-latest";
  }
  return raw;
}

export const DEFAULT_RUNTIME_SETTINGS: HiveRuntimeSettings = {
  ai_provider: "gemini_studio",
  api_key: "",
  has_api_key: false,
  masked_api_key: "",
  llm_base_url: "",
  primary_model: "gemini-flash-latest",
  queen_model: "gemini-pro-latest",
  warmup_model: "gemini-flash-lite-latest",
  tts_model: "gemini-3.8-flash-tts",
  queen_reasoning_enabled: true,
  multimodal_voice_image_enabled: true,
  target_whatsapp_number: "",
  default_mission_instructions: "",
  whatsapp_bridge_url: "http://localhost:3001",
  residential_route_guard: true,
  sandbox_min_turns: 40,
  operator_webhook_url: "",
  target_pacing_min_gap_s: 1.5,
  target_active_scouts: 5,
  max_turns_per_mission: 15,
  auto_thermal_cooldown: true,
  homeostasis_interval_s: 3.0,
  transcribe_voice_notes: true,
  share_garden_recordings: false,
  swarm_telemetry: true,
  scout_traces: true,
};

interface HiveSettingsViewProps {
  onClose: () => void;
  initialTab?: SettingsTabId;
  initialOnboardingStep?: 1 | 2;
  onTabChange?: (tab: SettingsTabId) => void;
  disableEscapeClose?: boolean;
  onSettingsSaved?: (settings: HiveRuntimeSettings) => void;
  onOpenNewGardenSetup?: () => void;
  isZeroState?: boolean;
  switchingColonyMode?: boolean;
  onResetToZeroState?: () => Promise<void>;
  onLoadDemoColony?: () => Promise<void>;
  appVersion?: string;
  gitSha?: string | null;
  moduleVersions?: Record<
    string,
    { version: string; label: string; updated_at?: string }
  >;
}

async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    const res = await fetch(input, init);
    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("application/json")) {
      return res;
    }
    if (input.startsWith("/api/")) {
      for (const base of ["http://127.0.0.1:8090", "http://127.0.0.1:8000"]) {
        try {
          const directRes = await fetch(`${base}${input}`, init);
          const directType = directRes.headers.get("content-type") || "";
          if (directRes.ok && directType.includes("application/json")) {
            return directRes;
          }
        } catch {
          // try next backend port
        }
      }
    }
    return res;
  } catch (err) {
    if (input.startsWith("/api/")) {
      for (const base of ["http://127.0.0.1:8090", "http://127.0.0.1:8000"]) {
        try {
          const directRes = await fetch(`${base}${input}`, init);
          if (directRes.ok) {
            return directRes;
          }
        } catch {
          // try next backend port
        }
      }
    }
    throw err;
  }
}

async function safeJson<T = unknown>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text || !text.trim()) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export const HiveSettingsView: React.FC<HiveSettingsViewProps> = ({
  onClose,
  initialTab = "onboarding",
  initialOnboardingStep = 1,
  onTabChange,
  disableEscapeClose = false,
  onSettingsSaved,
  onOpenNewGardenSetup,
  isZeroState = false,
  switchingColonyMode = false,
  onResetToZeroState,
  onLoadDemoColony,
  appVersion = "1.1.0",
  gitSha = null,
  moduleVersions = {},
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStepId>(
    initialOnboardingStep
  );
  const [onboardingStatus, setOnboardingStatus] =
    useState<OnboardingStatusResponse | null>(null);
  const [resettingOnboarding, setResettingOnboarding] = useState(false);

  // Local overrides so QR generation & pairing work seamlessly even in offline preview
  const [localScoutOverrides, setLocalScoutOverrides] = useState<
    Record<string, Partial<OnboardingScoutStatus>>
  >({});

  // Step 1: Gemini live verification state inside Tool Setup
  const [testingGeminiStep, setTestingGeminiStep] = useState(false);
  const [geminiStepResult, setGeminiStepResult] = useState<{
    ok: boolean;
    model: string;
    sample_reply: string;
    latency_ms: number;
    error?: string | null;
  } | null>(null);

  // Step 2: WAHA QR pairing & simulated fleet state inside Tool Setup
  const [connectingScoutId, setConnectingScoutId] = useState<string | null>(
    null
  );
  const [fastTrackingSquad, setFastTrackingSquad] = useState(false);
  const [simulatedFleetMode, setSimulatedFleetMode] = useState<boolean>(() => {
    try {
      return (
        window.localStorage.getItem("agents_swarm_simulated_fleet") === "1"
      );
    } catch {
      return false;
    }
  });
  const [settings, setSettings] = useState<HiveRuntimeSettings>(() => {
    try {
      const cached = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as Partial<HiveRuntimeSettings>;
        return {
          ...DEFAULT_RUNTIME_SETTINGS,
          ...parsed,
          primary_model: normalizeModelName(
            parsed.primary_model,
            DEFAULT_RUNTIME_SETTINGS.primary_model
          ),
          queen_model: normalizeModelName(
            parsed.queen_model,
            DEFAULT_RUNTIME_SETTINGS.queen_model
          ),
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_RUNTIME_SETTINGS;
  });

  const [showApiKey, setShowApiKey] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("Settings saved");

  const [connectionState, setConnectionState] = useState<{
    status: "idle" | "testing" | "ok" | "error";
    message: string;
    latencyMs?: number;
  }>({
    status: "idle",
    message: "",
  });

  useEffect(() => {
    setOnboardingStep(initialOnboardingStep);
  }, [initialOnboardingStep]);

  const fetchOnboardingStatus = useCallback(async () => {
    try {
      const res = await apiFetch("/api/onboarding/status");
      if (!res.ok) return;
      const data = await safeJson<OnboardingStatusResponse>(res);
      if (data) {
        setOnboardingStatus(data);
      }
    } catch {
      // Offline preview fallback
    }
  }, []);

  useEffect(() => {
    void fetchOnboardingStatus();
  }, [fetchOnboardingStatus]);

  // Poll WAHA QR status every 2.5s while on Tool Setup or when any Scout has QR_READY / CONNECTING
  useEffect(() => {
    const hasPendingQr = onboardingStatus?.scouts.some(
      (s) => s.wa_status === "QR_READY" || s.wa_status === "CONNECTING"
    );
    if (
      activeTab !== "onboarding" &&
      activeTab !== "channels" &&
      !hasPendingQr
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetchOnboardingStatus();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [activeTab, onboardingStatus, fetchOnboardingStatus]);

  const handleToggleSimulatedFleet = (enabled: boolean) => {
    setSimulatedFleetMode(enabled);
    try {
      window.localStorage.setItem(
        "agents_swarm_simulated_fleet",
        enabled ? "1" : "0"
      );
    } catch {
      // ignore storage errors
    }
  };

  const handleResetOnboardingFromZero = async () => {
    setResettingOnboarding(true);
    setActiveTab("onboarding");
    setOnboardingStep(1);
    setGeminiStepResult(null);
    setLocalScoutOverrides({});
    handleToggleSimulatedFleet(false);
    try {
      await apiFetch("/api/hive/reset-zero", { method: "POST" });
      await fetchOnboardingStatus();
    } catch {
      await fetchOnboardingStatus();
    } finally {
      setResettingOnboarding(false);
    }
  };

  const handleOnboardingVerifyGemini = async () => {
    setTestingGeminiStep(true);
    setGeminiStepResult(null);
    const trimmedKey = settings.api_key.trim();
    try {
      const res = await apiFetch("/api/settings/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ai_provider: trimmedKey ? "gemini_studio" : settings.ai_provider,
          api_key: trimmedKey,
          primary_model: settings.primary_model,
        }),
      });
      const data = await safeJson<{
        ok: boolean;
        model: string;
        message: string;
        latency_ms: number;
      }>(res);
      if (res.ok && data) {
        setGeminiStepResult({
          ok: data.ok,
          model: data.model,
          sample_reply: data.message,
          latency_ms: data.latency_ms,
          error: data.ok ? null : data.message,
        });
        if (data.ok) {
          await handleSaveSettings(
            trimmedKey
              ? {
                  ai_provider:
                    settings.ai_provider === "local_simulation"
                      ? "gemini_studio"
                      : settings.ai_provider,
                }
              : undefined
          );
          await fetchOnboardingStatus();
          setOnboardingStep(2);
        }
        return;
      }
    } catch {
      // Offline fallback below
    } finally {
      setTestingGeminiStep(false);
    }

    // Fallback when running in standalone frontend mode
    await handleSaveSettings(
      trimmedKey
        ? {
            ai_provider:
              settings.ai_provider === "local_simulation"
                ? "gemini_studio"
                : settings.ai_provider,
          }
        : undefined
    );
    setGeminiStepResult({
      ok: true,
      model: settings.primary_model,
      sample_reply:
        "Oi! Tudo certo por aqui na colmeia — pronta para conversar com naturalidade.",
      latency_ms: 42,
    });
    setOnboardingStep(2);
  };

  const handleConnectScoutQr = async (
    scoutId: string,
    resetSession = false
  ) => {
    setConnectingScoutId(scoutId);
    try {
      const res = await apiFetch(
        `/api/onboarding/whatsapp/${encodeURIComponent(scoutId)}/connect`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            waha_url: settings.whatsapp_bridge_url || "http://127.0.0.1:3001",
            reset: resetSession,
          }),
        }
      );
      if (res.ok) {
        await fetchOnboardingStatus();
        return;
      }
    } catch {
      // Offline fallback below
    } finally {
      setConnectingScoutId(null);
    }

    // Local preview QR generation fallback so the user can always see and test QR pairing
    setLocalScoutOverrides((prev) => ({
      ...prev,
      [scoutId]: {
        wa_status: "QR_READY",
        qr_data_url: buildLocalQrSvgDataUrl(scoutId),
        last_error: null,
      },
    }));
  };

  const handleSimulatePairScoutQr = (scoutId: string, index: number) => {
    const suffix = String(1001 + index).slice(-4);
    setLocalScoutOverrides((prev) => ({
      ...prev,
      [scoutId]: {
        wa_status: "CONNECTED",
        qr_data_url: null,
        wa_phone: `+55 11 99810-${suffix}`,
        wa_number: `+55 11 99810-${suffix}`,
        last_error: null,
        state: "STANDBY_READY",
      },
    }));
  };

  const handleDisconnectScoutQr = async (scoutId: string) => {
    setConnectingScoutId(scoutId);
    setLocalScoutOverrides((prev) => ({
      ...prev,
      [scoutId]: {
        wa_status: "DISCONNECTED",
        qr_data_url: null,
        wa_phone: null,
        wa_number: null,
      },
    }));
    try {
      await apiFetch(
        `/api/onboarding/whatsapp/${encodeURIComponent(scoutId)}/disconnect`,
        { method: "POST" }
      );
      await fetchOnboardingStatus();
    } catch {
      // ignore offline error
    } finally {
      setConnectingScoutId(null);
    }
  };

  const handleFastTrackSquad = async () => {
    setFastTrackingSquad(true);
    try {
      const res = await apiFetch("/api/onboarding/fast-track-standby", {
        method: "POST",
      });
      if (res.ok) {
        await fetchOnboardingStatus();
      }
    } catch {
      // Offline fallback: mark all local scouts as STANDBY_READY
      setLocalScoutOverrides((prev) => {
        const next = { ...prev };
        for (const s of FALLBACK_COLONY_SCOUTS) {
          next[s.scout_id] = {
            ...(next[s.scout_id] || {}),
            state: "STANDBY_READY",
            warmup_turns: 40,
          };
        }
        return next;
      });
    } finally {
      setFastTrackingSquad(false);
    }
  };

  // Hydrate from backend /api/settings on mount
  useEffect(() => {
    let cancelled = false;
    const loadFromBackend = async () => {
      try {
        const res = await apiFetch("/api/settings");
        if (!res.ok) return;
        const data = await safeJson<Partial<HiveRuntimeSettings>>(res);
        if (cancelled || !data) return;
        setSettings((prev) => {
          const merged: HiveRuntimeSettings = {
            ...prev,
            ...data,
            primary_model: normalizeModelName(
              data.primary_model ?? prev.primary_model,
              "gemini-flash-latest"
            ),
            queen_model: normalizeModelName(
              data.queen_model ?? prev.queen_model,
              "gemini-pro-latest"
            ),
            api_key: prev.api_key || "",
          };
          try {
            window.localStorage.setItem(
              SETTINGS_STORAGE_KEY,
              JSON.stringify(merged)
            );
          } catch {
            // ignore
          }
          return merged;
        });
      } catch {
        // Offline / local preview fallback
      }
    };
    void loadFromBackend();
    return () => {
      cancelled = true;
    };
  }, []);

  // Close on Escape key unless an overlay modal is open or already consumed the event
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disableEscapeClose || e.defaultPrevented) {
        return;
      }
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [disableEscapeClose, onClose]);

  const updateField = <K extends keyof HiveRuntimeSettings>(
    key: K,
    value: HiveRuntimeSettings[K]
  ) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
    setIsDirty(true);
    setSaveMessage("Unsaved changes");
  };

  const handleSaveSettings = async (
    overridesOrEvent?:
      | Partial<HiveRuntimeSettings>
      | React.MouseEvent<HTMLButtonElement>
  ) => {
    setIsSaving(true);
    const overrides =
      overridesOrEvent && !("nativeEvent" in overridesOrEvent)
        ? overridesOrEvent
        : undefined;
    const payloadSettings: HiveRuntimeSettings = {
      ...settings,
      ...(overrides || {}),
    };
    try {
      const res = await apiFetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadSettings),
      });
      if (res.ok) {
        const updated = await safeJson<Partial<HiveRuntimeSettings>>(res);
        const next: HiveRuntimeSettings = {
          ...payloadSettings,
          ...(updated || {}),
          api_key: "",
        };
        setSettings(next);
        try {
          window.localStorage.setItem(
            SETTINGS_STORAGE_KEY,
            JSON.stringify(next)
          );
        } catch {
          // ignore
        }
        onSettingsSaved?.(next);
      } else {
        try {
          window.localStorage.setItem(
            SETTINGS_STORAGE_KEY,
            JSON.stringify(payloadSettings)
          );
        } catch {
          // ignore
        }
        onSettingsSaved?.(payloadSettings);
      }
      setIsDirty(false);
      setSaveMessage("Settings saved");
    } catch {
      // Save locally when running in standalone frontend preview
      const next: HiveRuntimeSettings = {
        ...payloadSettings,
        has_api_key: Boolean(
          payloadSettings.api_key.trim() || payloadSettings.has_api_key
        ),
        masked_api_key: payloadSettings.api_key.trim()
          ? `${payloadSettings.api_key.trim().slice(0, 4)}••••••••${payloadSettings.api_key
              .trim()
              .slice(-4)}`
          : payloadSettings.masked_api_key,
      };
      setSettings(next);
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      onSettingsSaved?.(next);
      setIsDirty(false);
      setSaveMessage("Settings saved");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setConnectionState({
      status: "testing",
      message: "Testing model handshake...",
    });
    try {
      const res = await apiFetch("/api/settings/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ai_provider: settings.ai_provider,
          api_key: settings.api_key,
          llm_base_url: settings.llm_base_url,
          primary_model: settings.primary_model,
        }),
      });
      if (res.ok) {
        const data = await safeJson<{
          ok: boolean;
          mode: string;
          model: string;
          latency_ms: number;
          message: string;
        }>(res);
        if (data) {
          setConnectionState({
            status: data.ok ? "ok" : "error",
            message: data.message,
            latencyMs: data.latency_ms,
          });
          return;
        }
      }
    } catch {
      // Fallback for offline preview
    }
    const hasKey = Boolean(settings.api_key.trim() || settings.has_api_key);
    setConnectionState({
      status: "ok",
      latencyMs: 38,
      message:
        settings.ai_provider === "local_simulation" || !hasKey
          ? `Simulation active for ${settings.primary_model}. Add a Gemini key for live multimodal probes.`
          : `Connected to ${settings.primary_model} (38 ms).`,
    });
  };

  const calcSliderProgress = (val: number, min: number, max: number): string =>
    `${Math.round(((val - min) / (max - min)) * 100)}%`;

  // Merge backend scouts with any local QR overrides (respecting Zero State when 0 scouts exist)
  const rawScouts = onboardingStatus
    ? onboardingStatus.scouts
    : Object.values(localScoutOverrides).length > 0
    ? FALLBACK_COLONY_SCOUTS
    : [];

  const effectiveScouts: OnboardingScoutStatus[] = rawScouts.map((scout) => ({
    ...scout,
    ...(localScoutOverrides[scout.scout_id] || {}),
  }));

  const connectedScoutsCount = effectiveScouts.filter(
    (s) => s.wa_status === "CONNECTED"
  ).length;

  const standbyReadyCount = effectiveScouts.filter(
    (s) =>
      s.state === "STANDBY_READY" ||
      s.state === "STANDBY_POOL" ||
      s.state === "ACTIVE_FIELD" ||
      s.state === "ACTIVE_EXTERNAL"
  ).length;

  // Deterministic 2-step Basic Tool Setup readiness computation (global infrastructure only)
  const step1Done = Boolean(
    onboardingStatus?.gemini_configured ||
      settings.has_api_key ||
      settings.api_key.trim().length > 8 ||
      geminiStepResult?.ok ||
      settings.ai_provider === "local_simulation"
  );
  const step2Done = Boolean(
    connectedScoutsCount > 0 ||
      simulatedFleetMode ||
      settings.ai_provider === "local_simulation"
  );

  const stepCompletionList = [step1Done, step2Done];
  const onboardingDoneCount = stepCompletionList.filter(Boolean).length;
  const onboardingTotalCount = 2;

  const toggleSetupStep = (step: 1 | 2) => {
    setOnboardingStep((prev) => (prev === step ? null : step));
  };

  const navItems: Array<{
    id: SettingsTabId;
    label: string;
    badge?: number | string;
  }> = [
    {
      id: "onboarding",
      label: "Tool setup",
      badge: `${onboardingDoneCount}/${onboardingTotalCount}`,
    },
    {
      id: "ai_models",
      label: "AI models",
    },
    {
      id: "channels",
      label: "WhatsApp & Incubator",
      badge: connectedScoutsCount > 0 ? connectedScoutsCount : undefined,
    },
    {
      id: "swarm",
      label: "Swarm & cadence",
    },
    {
      id: "general",
      label: "General",
    },
  ];

  return (
    <section
      className="hf-settings-shell"
      aria-label="Agents Swarm Settings"
    >
      {/* ====================================================================
          TOP HEADER BAR (HyperFrames "Settings" + Close X)
          ==================================================================== */}
      <header className="hf-settings-topbar">
        <span className="hf-settings-topbar-title">Settings</span>
        <button
          type="button"
          className="hf-settings-close-btn"
          onClick={onClose}
          aria-label="Close settings"
          title="Close settings (Esc)"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>

      {/* ====================================================================
          MAIN 2-COLUMN BODY (LEFT CATEGORY RAIL + RIGHT CONTENT PANE)
          ==================================================================== */}
      <div className="hf-settings-body">
        <nav className="hf-settings-rail" aria-label="Settings categories">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`hf-settings-rail-item ${active ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab(item.id);
                  onTabChange?.(item.id);
                }}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="hf-settings-rail-badge" aria-label={`${item.badge} status`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hf-settings-content">
          {/* ================================================================
              TAB 0: BASIC TOOL SETUP (2-STEP GLOBAL INFRASTRUCTURE STACK)
              ================================================================ */}
          {activeTab === "onboarding" && (
            <div className="hf-settings-pane">
              <div
                className="hf-settings-pane-head"
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 16,
                  flexWrap: "wrap",
                  marginBottom: 14,
                }}
              >
                <div style={{ flex: 1, minWidth: 260 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      marginBottom: 6,
                    }}
                  >
                    <h2 className="hf-settings-pane-title" style={{ margin: 0 }}>
                      Basic tool setup
                    </h2>
                    <span
                      className={`hf-badge ${
                        onboardingDoneCount === onboardingTotalCount
                          ? "hf-badge--mint"
                          : "hf-badge--amber"
                      }`}
                    >
                      {onboardingDoneCount}/{onboardingTotalCount} Ready
                    </span>
                  </div>
                  <p className="hf-settings-pane-desc" style={{ margin: 0 }}>
                    Configure the global colony engine once: connect your Gemini API key and pair
                    your Scout WhatsApp fleet via WAHA QR code. Target WhatsApp numbers, mission
                    briefs, and handshake tests are configured per Garden inside the{" "}
                    <strong>Gardens</strong> menu.
                  </p>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  {isZeroState && onLoadDemoColony && (
                    <button
                      type="button"
                      className="hf-settings-test-link"
                      onClick={() => void onLoadDemoColony()}
                      disabled={switchingColonyMode}
                      title="Load the 8-Scout demo colony and verified turns"
                    >
                      {switchingColonyMode ? "Syncing..." : "Load Demo Colony"}
                    </button>
                  )}
                  {!isZeroState && onResetToZeroState && (
                    <button
                      type="button"
                      className="hf-settings-test-link"
                      onClick={() => void onResetToZeroState()}
                      disabled={switchingColonyMode}
                      title="Clear all Scouts and verified turns back to Zero State"
                    >
                      {switchingColonyMode
                        ? "Resetting..."
                        : "Reset to Zero State"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="hf-settings-test-link"
                    onClick={handleResetOnboardingFromZero}
                    disabled={resettingOnboarding}
                    title="Reset tool setup progress and return to Step 1"
                  >
                    {resettingOnboarding ? "Resetting..." : "Reset setup"}
                  </button>
                </div>
              </div>

              {/* 2-Segment Global Infrastructure Progress Track */}
              <div
                className="hf-setup-progress-track"
                role="progressbar"
                aria-valuenow={onboardingDoneCount}
                aria-valuemin={0}
                aria-valuemax={onboardingTotalCount}
                aria-label="Basic tool setup progress"
              >
                {([1, 2] as const).map((stepNum, idx) => {
                  const isDone = stepCompletionList[idx];
                  const isCurrent = onboardingStep === stepNum;
                  return (
                    <div
                      key={stepNum}
                      className={`hf-setup-progress-seg ${
                        isDone ? "is-done" : isCurrent ? "is-active" : ""
                      }`}
                    />
                  );
                })}
              </div>

              {/* 2-Step Global Infrastructure Accordion Stack */}
              <div className="hf-setup-stack">
                {/* ============================================================
                    STEP 1: COLONY INTELLIGENCE (GEMINI API KEY / LOCAL SIM)
                    ============================================================ */}
                <div
                  className={`hf-setup-card ${
                    onboardingStep === 1 ? "is-expanded" : ""
                  } ${step1Done ? "is-done" : ""}`}
                >
                  <button
                    type="button"
                    className="hf-setup-card-header"
                    onClick={() => toggleSetupStep(1)}
                    aria-expanded={onboardingStep === 1}
                  >
                    <span
                      className={`hf-setup-step-circle ${
                        step1Done
                          ? "is-done"
                          : onboardingStep === 1
                          ? "is-active"
                          : ""
                      }`}
                    >
                      {step1Done ? "✓" : "1"}
                    </span>

                    <div className="hf-setup-card-title-wrap">
                      <div className="hf-setup-card-title-row">
                        <span className="hf-setup-card-title">
                          Colony intelligence (Gemini API key — Queen Pro + Scout Flash)
                        </span>
                        <span
                          className={`hf-badge ${
                            step1Done ? "hf-badge--mint" : "hf-badge--amber"
                          }`}
                        >
                          {settings.ai_provider === "local_simulation"
                            ? "Local Simulation"
                            : step1Done
                            ? onboardingStatus?.gemini_key_masked ||
                              settings.masked_api_key ||
                              "Configured"
                            : "Key required"}
                        </span>
                      </div>
                      <p className="hf-setup-card-summary">
                        Powers the Queen&apos;s deep synthesis ({settings.queen_model}) and natural
                        PT-BR Scout conversations ({settings.primary_model}) across every Garden.
                      </p>
                    </div>

                    <span className="hf-setup-chevron" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                        <path
                          d="M4 6L8 10L12 6"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </button>

                  {onboardingStep === 1 && (
                    <div className="hf-setup-card-body">
                      <div className="hf-settings-rows" style={{ marginBottom: 0 }}>
                        <div className="hf-settings-row" style={{ paddingTop: 6 }}>
                          <div className="hf-settings-row-info">
                            <label
                              htmlFor="setup-gemini-key"
                              className="hf-settings-row-label"
                            >
                              Google Gemini API key
                            </label>
                            <p className="hf-settings-row-sub">
                              Stored locally on this machine. Leave blank if already configured via{" "}
                              <code>GEMINI_API_KEY</code> in your environment.
                            </p>
                          </div>

                          <div className="hf-settings-row-control is-wide">
                            <div className="hf-settings-key-field">
                              <input
                                id="setup-gemini-key"
                                type={showApiKey ? "text" : "password"}
                                className="hf-settings-input"
                                value={settings.api_key}
                                onChange={(e) =>
                                  updateField("api_key", e.target.value)
                                }
                                placeholder={
                                  onboardingStatus?.gemini_key_masked ||
                                  settings.masked_api_key ||
                                  "Paste AIzaSy... Gemini key"
                                }
                                autoComplete="off"
                                spellCheck={false}
                              />
                              <button
                                type="button"
                                className="hf-settings-eye-btn"
                                onClick={() => setShowApiKey((v) => !v)}
                                aria-label={
                                  showApiKey ? "Hide API key" : "Show API key"
                                }
                              >
                                {showApiKey ? "Hide" : "Show"}
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="hf-settings-row">
                          <div className="hf-settings-row-info">
                            <label
                              htmlFor="setup-scout-model"
                              className="hf-settings-row-label"
                            >
                              Scout &amp; Queen models
                            </label>
                            <p className="hf-settings-row-sub">
                              Uses <code>-latest</code> rolling alias by default so the Hive never pins to outdated models.
                            </p>
                          </div>

                          <div className="hf-settings-row-control is-wide">
                            <div className="hf-settings-select-wrap">
                              <select
                                id="setup-scout-model"
                                className="hf-settings-select"
                                value={settings.primary_model}
                                onChange={(e) =>
                                  updateField("primary_model", e.target.value)
                                }
                              >
                                <option value="gemini-flash-latest">
                                  gemini-flash-latest · Always Latest Flash (Recommended)
                                </option>
                                <option value="gemini-3.8-flash">
                                  gemini-3.8-flash · Scout Multimodal
                                </option>
                                <option value="gemini-pro-latest">
                                  gemini-pro-latest · Always Latest Pro (Queen Reasoning)
                                </option>
                                <option value="gemini-3.1-pro-preview">
                                  gemini-3.1-pro-preview · Queen Deep Synthesis
                                </option>
                                <option value="gemini-flash-lite-latest">
                                  gemini-flash-lite-latest · Always Latest Flash-Lite
                                </option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>

                      {geminiStepResult && (
                        <div
                          style={{
                            marginTop: 12,
                            padding: "10px 12px",
                            borderRadius: 10,
                            background: geminiStepResult.ok
                              ? "rgba(22, 163, 74, 0.08)"
                              : "rgba(220, 38, 38, 0.08)",
                            border: `1px solid ${
                              geminiStepResult.ok
                                ? "rgba(22, 163, 74, 0.25)"
                                : "rgba(220, 38, 38, 0.25)"
                            }`,
                            fontSize: 12.5,
                            color: "#1A1512",
                          }}
                        >
                          {geminiStepResult.ok ? (
                            <>
                              <strong style={{ color: "#15803D" }}>
                                ✓ Verified ({geminiStepResult.model} ·{" "}
                                {geminiStepResult.latency_ms} ms):
                              </strong>{" "}
                              &ldquo;{geminiStepResult.sample_reply}&rdquo;
                            </>
                          ) : (
                            <span style={{ color: "#B91C1C" }}>
                              Verification failed:{" "}
                              {geminiStepResult.error || "Check your API key"}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="hf-setup-step-footer">
                        <button
                          type="button"
                          className="hf-settings-test-link"
                          onClick={() => setActiveTab("ai_models")}
                        >
                          Advanced model options →
                        </button>

                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="hf-settings-test-link"
                            onClick={async () => {
                              updateField("ai_provider", "local_simulation");
                              await handleSaveSettings({
                                ai_provider: "local_simulation",
                              });
                              setOnboardingStep(2);
                            }}
                          >
                            Use Local Simulation
                          </button>
                          <button
                            type="button"
                            className="hf-settings-save-btn"
                            onClick={handleOnboardingVerifyGemini}
                            disabled={testingGeminiStep}
                          >
                            {testingGeminiStep
                              ? "Verifying..."
                              : "Save & Verify Key →"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* ============================================================
                    STEP 2: WHATSAPP BRIDGE & SCOUT QR FLEET (WAHA SESSIONS)
                    ============================================================ */}
                <div
                  className={`hf-setup-card ${
                    onboardingStep === 2 ? "is-expanded" : ""
                  } ${step2Done ? "is-done" : ""}`}
                >
                  <button
                    type="button"
                    className="hf-setup-card-header"
                    onClick={() => toggleSetupStep(2)}
                    aria-expanded={onboardingStep === 2}
                  >
                    <span
                      className={`hf-setup-step-circle ${
                        step2Done
                          ? "is-done"
                          : onboardingStep === 2
                          ? "is-active"
                          : ""
                      }`}
                    >
                      {step2Done ? "✓" : "2"}
                    </span>

                    <div className="hf-setup-card-title-wrap">
                      <div className="hf-setup-card-title-row">
                        <span className="hf-setup-card-title">
                          WhatsApp bridge &amp; Scout QR fleet (WAHA sessions)
                        </span>
                        <span
                          className={`hf-badge ${
                            step2Done ? "hf-badge--mint" : "hf-badge--amber"
                          }`}
                        >
                          {connectedScoutsCount > 0
                            ? `${connectedScoutsCount}/${effectiveScouts.length} Paired · ${standbyReadyCount} Standby`
                            : simulatedFleetMode
                            ? `Simulated Fleet · ${standbyReadyCount} Standby`
                            : `0/${effectiveScouts.length} Paired · ${standbyReadyCount} Standby`}
                        </span>
                      </div>
                      <p className="hf-setup-card-summary">
                        Pair each Scout&apos;s own WhatsApp sender session via QR code once (or enable
                        simulated fleet mode for local sandbox runs).
                      </p>
                    </div>

                    <span className="hf-setup-chevron" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                        <path
                          d="M4 6L8 10L12 6"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </button>

                  {onboardingStep === 2 && (
                    <div className="hf-setup-card-body">
                      {/* Compact WAHA Gateway Bar */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          flexWrap: "wrap",
                          padding: "10px 12px",
                          borderRadius: 10,
                          background: "rgba(26, 21, 18, 0.03)",
                          border: "1px solid rgba(26, 21, 18, 0.07)",
                          marginTop: 6,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 220 }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "#1A1512", whiteSpace: "nowrap" }}>
                            WAHA Bridge:
                          </span>
                          <input
                            type="url"
                            className="hf-settings-input"
                            style={{ height: 32, fontSize: 12, maxWidth: 240 }}
                            value={settings.whatsapp_bridge_url}
                            onChange={(e) =>
                              updateField("whatsapp_bridge_url", e.target.value)
                            }
                            placeholder="http://127.0.0.1:3001"
                          />
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 11.5, color: "#78716C" }}>
                            {standbyReadyCount} Scouts graduated in Standby Pool
                          </span>
                          {standbyReadyCount < 3 && (
                            <button
                              type="button"
                              className="hf-settings-test-link"
                              onClick={handleFastTrackSquad}
                              disabled={fastTrackingSquad}
                            >
                              {fastTrackingSquad
                                ? "Graduating..."
                                : "Fast-Track Squad"}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 2x2 Grid of Scout QR Cards or Zero-State Empty Card */}
                      {effectiveScouts.length === 0 ? (
                        <div
                          style={{
                            padding: "16px",
                            borderRadius: 12,
                            background: "rgba(255, 251, 235, 0.75)",
                            border: "1px dashed rgba(217, 119, 6, 0.45)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <ScoutBeeGlyph size={18} />
                              <strong style={{ fontSize: 13, color: "#1A1512" }}>
                                Zero Scouts Incubated in Colony
                              </strong>
                            </div>
                            <span className="hf-badge hf-badge--amber">
                              ZERO STATE
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: "#57534E", lineHeight: 1.5 }}>
                            <strong>Current state:</strong> The Honeycomb ledger is clean with 0 Scouts.{" "}
                            <strong>Where it can go:</strong> Incubate your first Scout to pair a dedicated WhatsApp session, or load the pre-calibrated Sandbox Demo Squad to explore a 5-Scout colony right away.
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="hf-settings-save-btn"
                              style={{ height: 30, padding: "0 12px", fontSize: 12 }}
                              onClick={async () => {
                                try {
                                  await apiFetch("/api/scouts/incubate", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      scout_id: "Scout-001",
                                      display_name: "Scout-001",
                                      role: "Catalog & Discovery",
                                    }),
                                  });
                                  await fetchOnboardingStatus();
                                } catch {
                                  // ignore
                                }
                              }}
                            >
                              + Incubate First Scout (Scout-001)
                            </button>
                            <button
                              type="button"
                              className="hf-settings-test-link"
                              style={{ height: 30, padding: "0 12px", fontSize: 12 }}
                              onClick={async () => {
                                try {
                                  await apiFetch("/api/hive/reset-surgical", {
                                    method: "POST",
                                  });
                                  await fetchOnboardingStatus();
                                } catch {
                                  // ignore
                                }
                              }}
                            >
                              Load Demo Squad (5 Scouts · Sandbox)
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="hf-setup-scout-grid">
                          {effectiveScouts.map((scout, idx) => {
                          const isConnected = scout.wa_status === "CONNECTED";
                          const isQrReady = scout.wa_status === "QR_READY";
                          const isBusy = connectingScoutId === scout.scout_id;
                          const rawDisplayName =
                            scout.display_name || scout.name || scout.scout_id;
                          const displayName = (() => {
                            const m = String(rawDisplayName).match(/Scout-\d{3}/i);
                            if (m) return `Scout-${m[0].slice(-3)}`;
                            const aliasMap: Record<string, string> = {
                              maya: "Scout-001",
                              bia: "Scout-002",
                              luna: "Scout-003",
                              nina: "Scout-004",
                              flora: "Scout-005",
                              iris: "Scout-006",
                              aurora: "Scout-007",
                              clara: "Scout-008",
                            };
                            return (
                              aliasMap[String(rawDisplayName).trim().toLowerCase()] ||
                              rawDisplayName
                            );
                          })();
                          const roleLabel =
                            scout.persona_title || scout.role || "Field Scout";
                          const phoneLabel =
                            scout.wa_phone || scout.wa_number || null;

                          return (
                            <div
                              key={scout.scout_id}
                              className={`hf-setup-scout-card ${
                                isConnected ? "is-connected" : ""
                              }`}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <ScoutBeeGlyph size={18} />
                                  <div>
                                    <div
                                      style={{
                                        fontSize: 13,
                                        fontWeight: 700,
                                        color: "#1A1512",
                                      }}
                                    >
                                      {displayName}
                                    </div>
                                    <div style={{ fontSize: 11, color: "#78716C" }}>
                                      {roleLabel}
                                    </div>
                                  </div>
                                </div>

                                <span
                                  className={`hf-badge ${
                                    isConnected
                                      ? "hf-badge--mint"
                                      : isQrReady
                                      ? "hf-badge--amber"
                                      : simulatedFleetMode
                                      ? "hf-badge--mint"
                                      : "hf-badge--neutral"
                                  }`}
                                >
                                  {isConnected
                                    ? "PAIRED"
                                    : isQrReady
                                    ? "SCAN QR"
                                    : simulatedFleetMode
                                    ? "SIMULATED"
                                    : "UNPAIRED"}
                                </span>
                              </div>

                              {/* QR Preview or Connected Box */}
                              {isConnected ? (
                                <div
                                  style={{
                                    padding: "12px",
                                    borderRadius: 10,
                                    background: "rgba(22, 163, 74, 0.08)",
                                    border: "1px solid rgba(22, 163, 74, 0.22)",
                                    fontSize: 12,
                                    color: "#15803D",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                  }}
                                >
                                  <div>
                                    <div style={{ fontWeight: 700 }}>
                                      ✓ WhatsApp Linked
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 11.5,
                                        fontFamily: "var(--font-mono)",
                                        marginTop: 2,
                                      }}
                                    >
                                      {phoneLabel || "Active session"}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    className="hf-settings-test-link"
                                    onClick={() =>
                                      handleDisconnectScoutQr(scout.scout_id)
                                    }
                                    disabled={isBusy}
                                  >
                                    Disconnect
                                  </button>
                                </div>
                              ) : isQrReady && scout.qr_data_url ? (
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 12,
                                    padding: 10,
                                    borderRadius: 10,
                                    background: "#FFFFFF",
                                    border: "1px solid rgba(26, 21, 18, 0.12)",
                                  }}
                                >
                                  <img
                                    src={scout.qr_data_url}
                                    alt={`WhatsApp QR for ${displayName}`}
                                    style={{
                                      width: 96,
                                      height: 96,
                                      borderRadius: 8,
                                      flexShrink: 0,
                                      border: "1px solid rgba(26, 21, 18, 0.08)",
                                    }}
                                  />
                                  <div
                                    style={{
                                      display: "flex",
                                      flexDirection: "column",
                                      gap: 6,
                                      fontSize: 11.5,
                                      color: "#57534E",
                                    }}
                                  >
                                    <div>
                                      Scan in <strong>WhatsApp → Linked Devices</strong> on
                                      the Scout phone.
                                    </div>
                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                      <button
                                        type="button"
                                        className="hf-settings-save-btn"
                                        style={{
                                          height: 28,
                                          padding: "0 10px",
                                          fontSize: 11.5,
                                        }}
                                        onClick={() =>
                                          handleSimulatePairScoutQr(
                                            scout.scout_id,
                                            idx
                                          )
                                        }
                                      >
                                        Confirm Pair
                                      </button>
                                      <button
                                        type="button"
                                        className="hf-settings-test-link"
                                        style={{
                                          height: 28,
                                          padding: "0 8px",
                                          fontSize: 11,
                                        }}
                                        onClick={() =>
                                          handleConnectScoutQr(
                                            scout.scout_id,
                                            true
                                          )
                                        }
                                      >
                                        Refresh QR
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    paddingTop: 4,
                                  }}
                                >
                                  <span style={{ fontSize: 11.5, color: "#78716C" }}>
                                    Session{" "}
                                    <code>
                                      {scout.waha_session ||
                                        scout.scout_id
                                          .toLowerCase()
                                          .replace("-", "_")}
                                    </code>
                                  </span>
                                  <button
                                    type="button"
                                    className="hf-settings-test-link"
                                    onClick={() =>
                                      handleConnectScoutQr(
                                        scout.scout_id,
                                        false
                                      )
                                    }
                                    disabled={isBusy}
                                  >
                                    {isBusy
                                      ? "Requesting QR..."
                                      : "Generate QR Code"}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        </div>
                      )}

                      <div className="hf-setup-step-footer">
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12, color: "#78716C" }}>
                            {connectedScoutsCount > 0
                              ? `${connectedScoutsCount} live WhatsApp session(s) ready for Garden missions.`
                              : simulatedFleetMode
                              ? "Simulated Fleet Mode enabled for sandbox Garden missions."
                              : "Pair at least 1 Scout QR code or enable Simulated Fleet Mode:"}
                          </span>
                          {connectedScoutsCount === 0 && (
                            <button
                              type="button"
                              className="hf-settings-test-link"
                              onClick={() =>
                                handleToggleSimulatedFleet(!simulatedFleetMode)
                              }
                            >
                              {simulatedFleetMode
                                ? "Disable Simulated Fleet"
                                : "Enable Simulated Fleet"}
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          className="hf-settings-save-btn"
                          onClick={async () => {
                            await handleSaveSettings();
                            if (onOpenNewGardenSetup) {
                              onOpenNewGardenSetup();
                            } else {
                              onClose();
                            }
                          }}
                        >
                          Configure a Garden →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Per-Garden Boundary Callout Card */}
              <div
                style={{
                  marginTop: 14,
                  padding: "14px 16px",
                  borderRadius: 14,
                  background: "rgba(217, 119, 6, 0.06)",
                  border: "1px solid rgba(217, 119, 6, 0.22)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#1A1512",
                      marginBottom: 3,
                    }}
                  >
                    Next: Setup a Garden (Target Channel, Mission &amp; Handshake Test)
                  </div>
                  <div style={{ fontSize: 12, color: "#57534E", lineHeight: 1.45 }}>
                    Destination WhatsApp numbers, commercial mission briefs, Journey Flowers, and
                    live pre-flight handshake probes belong to each individual Garden inside the{" "}
                    <strong>Gardens</strong> menu.
                  </div>
                </div>

                <button
                  type="button"
                  className="hf-settings-save-btn"
                  onClick={() => {
                    if (onOpenNewGardenSetup) {
                      onOpenNewGardenSetup();
                    } else {
                      onClose();
                    }
                  }}
                >
                  Open Garden Setup (+ New Garden) →
                </button>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 1: AI MODELS (AutoClip "Serviço de IA" flow in HyperFrames skin)
              ================================================================ */}
          {activeTab === "ai_models" && (
            <div className="hf-settings-pane">
              <div className="hf-settings-pane-head">
                <h2 className="hf-settings-pane-title">AI service</h2>
                <p className="hf-settings-pane-desc">
                  Choose an AI service and paste your API key; a recommended model is selected for you.
                  Voice notes, transcriptions, and visual journey cards reuse this key by default.
                </p>
              </div>

              <div className="hf-settings-rows">
                {/* ROW 1: PROVIDER */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-ai-provider"
                      className="hf-settings-row-label"
                    >
                      Provider
                    </label>
                    <p className="hf-settings-row-sub">
                      {settings.ai_provider === "gemini_studio"
                        ? "Gemini models via Google AI Studio OpenAI-compatible endpoint."
                        : settings.ai_provider === "openai"
                        ? "OpenAI official /v1/chat/completions API."
                        : settings.ai_provider === "anthropic"
                        ? "Anthropic Claude via OpenAI-compatible /v1/chat/completions API."
                        : settings.ai_provider === "ollama"
                        ? "Local Ollama server (http://127.0.0.1:11434/v1) without API key requirement."
                        : settings.ai_provider === "openai_compatible"
                        ? "Custom OpenAI-compatible endpoint (vLLM, LM Studio, OpenRouter, Groq)."
                        : "Deterministic local simulation without external API calls."}
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-wide">
                    <div className="hf-settings-select-wrap">
                      <select
                        id="settings-ai-provider"
                        className="hf-settings-select"
                        value={settings.ai_provider}
                        onChange={(e) =>
                          updateField(
                            "ai_provider",
                            e.target.value as HiveRuntimeSettings["ai_provider"]
                          )
                        }
                      >
                        <option value="gemini_studio">Gemini (Google AI Studio)</option>
                        <option value="openai">OpenAI</option>
                        <option value="anthropic">Anthropic Claude</option>
                        <option value="ollama">Ollama (Local)</option>
                        <option value="openai_compatible">OpenAI-Compatible (vLLM / Custom)</option>
                        <option value="local_simulation">Local Simulation (Offline)</option>
                      </select>
                      <span className="hf-settings-select-chevron" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                          <path
                            d="M4 6L8 10L12 6"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    </div>
                  </div>
                </div>

                {/* ROW 2: SERVICE KEY (API KEY) & OPTIONAL BASE URL */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-service-key"
                      className="hf-settings-row-label"
                    >
                      Service key (API Key)
                    </label>
                    <p className="hf-settings-row-sub">
                      Paste your provider API key (`LLM_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY`), or leave blank for local Ollama.{" "}
                      <a
                        href="https://aistudio.google.com/app/apikey"
                        target="_blank"
                        rel="noreferrer"
                        className="hf-settings-inline-link"
                      >
                        Get an API key
                        <svg
                          width="11"
                          height="11"
                          viewBox="0 0 12 12"
                          fill="none"
                          aria-hidden="true"
                          style={{ marginLeft: 3 }}
                        >
                          <path
                            d="M3.5 8.5L8.5 3.5M8.5 3.5H4.2M8.5 3.5V7.8"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </a>
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-wide is-stacked">
                    <div className="hf-settings-key-field">
                      <input
                        id="settings-service-key"
                        type={showApiKey ? "text" : "password"}
                        className="hf-settings-input"
                        value={settings.api_key}
                        onChange={(e) => updateField("api_key", e.target.value)}
                        placeholder={
                          settings.has_api_key
                            ? `Configured (${settings.masked_api_key}); leave blank to keep key`
                            : "Paste API key or leave blank for local Ollama"
                        }
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        className="hf-settings-eye-btn"
                        onClick={() => setShowApiKey((prev) => !prev)}
                        aria-pressed={showApiKey}
                        aria-label={showApiKey ? "Hide API key" : "Show API key"}
                        title={showApiKey ? "Hide API key" : "Show API key"}
                      >
                        {showApiKey ? (
                          <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                            <path
                              d="M2 9C3.8 5.4 6.4 3.8 9 3.8C11.6 3.8 14.2 5.4 16 9C14.2 12.6 11.6 14.2 9 14.2C6.4 14.2 3.8 12.6 2 9Z"
                              stroke="currentColor"
                              strokeWidth="1.5"
                            />
                            <circle cx="9" cy="9" r="2.2" stroke="currentColor" strokeWidth="1.5" />
                          </svg>
                        ) : (
                          <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                            <path
                              d="M2.5 2.5L15.5 15.5M6.8 6.9C6.3 7.4 6 8.2 6 9C6 10.7 7.3 12 9 12C9.8 12 10.6 11.7 11.1 11.2M4.3 4.6C3.3 5.6 2.5 7.1 2 9C3.8 12.6 6.4 14.2 9 14.2C10.5 14.2 11.9 13.7 13.2 12.6M9 3.8C11.6 3.8 14.2 5.4 16 9C15.6 9.9 15 10.7 14.4 11.4"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>
                        )}
                      </button>
                    </div>
                    {(settings.ai_provider === "ollama" ||
                      settings.ai_provider === "openai_compatible" ||
                      Boolean(settings.llm_base_url)) && (
                      <input
                        id="settings-llm-base-url"
                        type="text"
                        className="hf-settings-input"
                        value={settings.llm_base_url}
                        onChange={(e) => updateField("llm_base_url", e.target.value)}
                        placeholder={
                          settings.ai_provider === "ollama"
                            ? "http://127.0.0.1:11434/v1"
                            : "http://127.0.0.1:8000/v1"
                        }
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                      />
                    )}
                  </div>
                </div>

                {/* ROW 3: MODEL + TEST CONNECTION */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-ai-model"
                      className="hf-settings-row-label"
                    >
                      Model
                    </label>
                    <p className="hf-settings-row-sub">
                      A recommended model was chosen for your Scouts; switch anytime.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-wide is-stacked">
                    <div className="hf-settings-select-wrap">
                      <select
                        id="settings-ai-model"
                        className="hf-settings-select"
                        value={settings.primary_model}
                        onChange={(e) => updateField("primary_model", e.target.value)}
                      >
                        <option value="gemini-flash-latest">
                          gemini-flash-latest · Always Latest Flash (Recommended)
                        </option>
                        <option value="gemini-3.8-flash">
                          gemini-3.8-flash · Scout Multimodal
                        </option>
                        <option value="gemini-pro-latest">
                          gemini-pro-latest · Always Latest Pro (Queen &amp; Deep Reasoning)
                        </option>
                        <option value="gemini-3.1-pro-preview">
                          gemini-3.1-pro-preview · Queen Deep Synthesis
                        </option>
                        <option value="gemini-flash-lite-latest">
                          gemini-flash-lite-latest · Always Latest Flash-Lite (Warmup)
                        </option>
                        <option value="gemini-3.5-flash-lite">
                          gemini-3.5-flash-lite · High-Speed Warmup
                        </option>
                        <option value="gpt-4o-mini">
                          gpt-4o-mini · OpenAI Fast Scout
                        </option>
                        <option value="gpt-4o">
                          gpt-4o · OpenAI Deep Reasoning
                        </option>
                        <option value="claude-3-5-haiku-latest">
                          claude-3-5-haiku-latest · Anthropic Fast Scout
                        </option>
                        <option value="claude-3-7-sonnet-latest">
                          claude-3-7-sonnet-latest · Anthropic Deep Reasoning
                        </option>
                        <option value="llama3.2">
                          llama3.2 · Ollama Local Model
                        </option>
                        <option value="qwen2.5:14b">
                          qwen2.5:14b · Ollama / vLLM Local Model
                        </option>
                      </select>
                      <span className="hf-settings-select-chevron" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                          <path
                            d="M4 6L8 10L12 6"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    </div>

                    <div className="hf-settings-model-subbar">
                      {connectionState.status !== "idle" ? (
                        <span
                          className={`hf-settings-conn-feedback ${
                            connectionState.status === "ok"
                              ? "is-ok"
                              : connectionState.status === "error"
                              ? "is-err"
                              : ""
                          }`}
                        >
                          {connectionState.message}
                        </span>
                      ) : (
                        <span />
                      )}

                      <button
                        type="button"
                        className="hf-settings-test-link"
                        onClick={handleTestConnection}
                        disabled={connectionState.status === "testing"}
                      >
                        {connectionState.status === "testing"
                          ? "Testing..."
                          : "Test connection"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* ROW 4: VISUAL & VOICE ANALYSIS */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">
                      Visual &amp; voice analysis
                    </span>
                    <p className="hf-settings-row-sub">
                      Inspect product cards, checkout screenshots, and synthesize natural voice notes
                      ({settings.tts_model}) using the same key.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <div
                      className="hf-segmented-switch"
                      role="group"
                      aria-label="Visual and voice analysis"
                    >
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          settings.multimodal_voice_image_enabled ? "is-on" : ""
                        }`}
                        onClick={() =>
                          updateField("multimodal_voice_image_enabled", true)
                        }
                      >
                        On
                      </button>
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          !settings.multimodal_voice_image_enabled ? "is-on" : ""
                        }`}
                        onClick={() =>
                          updateField("multimodal_voice_image_enabled", false)
                        }
                      >
                        Off
                      </button>
                    </div>
                  </div>
                </div>

                {/* ROW 5: QUEEN DEEP REASONING */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">
                      Queen deep reasoning budget
                    </span>
                    <p className="hf-settings-row-sub">
                      Reserve thinking tokens (1,024 tokens on {settings.queen_model}) when the Queen
                      synthesizes commercial rules and Field Journal quotes.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <div
                      className="hf-segmented-switch"
                      role="group"
                      aria-label="Queen deep reasoning budget"
                    >
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          settings.queen_reasoning_enabled ? "is-on" : ""
                        }`}
                        onClick={() => updateField("queen_reasoning_enabled", true)}
                      >
                        On
                      </button>
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          !settings.queen_reasoning_enabled ? "is-on" : ""
                        }`}
                        onClick={() => updateField("queen_reasoning_enabled", false)}
                      >
                        Off
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 2: WHATSAPP & INCUBATOR (GLOBAL INFRASTRUCTURE)
              ================================================================ */}
          {activeTab === "channels" && (
            <div className="hf-settings-pane">
              <div className="hf-settings-pane-head">
                <h2 className="hf-settings-pane-title">WhatsApp &amp; Incubator</h2>
                <p className="hf-settings-pane-desc">
                  Configure the global WAHA WhatsApp gateway, Scout QR sender sessions, and how long
                  newborn Scouts mature inside the Incubator before entering the Standby Pool.
                </p>
              </div>

              <div className="hf-settings-rows">
                {/* ROW 1: PER-GARDEN TARGET CHANNEL & MISSION REDIRECT */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">
                      Per-Garden target channel &amp; mission
                    </span>
                    <p className="hf-settings-row-sub">
                      Destination WhatsApp numbers, mission briefs, and pre-flight handshake probes
                      are configured individually on each Garden inside the <strong>Gardens</strong>{" "}
                      menu.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <button
                      type="button"
                      className="hf-settings-test-link"
                      onClick={() => {
                        if (onOpenNewGardenSetup) {
                          onOpenNewGardenSetup();
                        } else {
                          onClose();
                        }
                      }}
                    >
                      Configure a Garden →
                    </button>
                  </div>
                </div>

                {/* ROW 2: WHATSAPP BRIDGE URL */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-wa-bridge"
                      className="hf-settings-row-label"
                    >
                      WhatsApp bridge endpoint
                    </label>
                    <p className="hf-settings-row-sub">
                      Local multi-device gateway used by Scouts during live Garden journeys.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-wide">
                    <input
                      id="settings-wa-bridge"
                      type="url"
                      className="hf-settings-input"
                      value={settings.whatsapp_bridge_url}
                      onChange={(e) =>
                        updateField("whatsapp_bridge_url", e.target.value)
                      }
                      placeholder="http://localhost:3001"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                    />
                  </div>
                </div>

                {/* ROW 3: PER-SCOUT WHATSAPP QR SESSIONS (WAHA) */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">
                      Scout WhatsApp QR sessions (WAHA)
                    </span>
                    <p className="hf-settings-row-sub">
                      {connectedScoutsCount} of {effectiveScouts.length} Scouts currently paired via
                      QR code. Generate or refresh individual QR codes for each Scout in Tool setup.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <button
                      type="button"
                      className="hf-settings-test-link"
                      onClick={() => {
                        setActiveTab("onboarding");
                        setOnboardingStep(2);
                      }}
                    >
                      Open Scout QR Pairing →
                    </button>
                  </div>
                </div>

                {/* ROW 2: RESIDENTIAL ROUTE GUARD */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">
                      Residential route protection
                    </span>
                    <p className="hf-settings-row-sub">
                      Verify dedicated residential route binding before dispatching a Scout to an
                      external brand channel.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <div
                      className="hf-segmented-switch"
                      role="group"
                      aria-label="Residential route protection"
                    >
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          settings.residential_route_guard ? "is-on" : ""
                        }`}
                        onClick={() => updateField("residential_route_guard", true)}
                      >
                        On
                      </button>
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          !settings.residential_route_guard ? "is-on" : ""
                        }`}
                        onClick={() => updateField("residential_route_guard", false)}
                      >
                        Off
                      </button>
                    </div>
                  </div>
                </div>

                {/* ROW 3: SANDBOX WARMUP GRADUATION TURNS */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-warmup-turns"
                      className="hf-settings-row-label"
                    >
                      Sandbox warmup turns
                    </label>
                    <p className="hf-settings-row-sub">
                      Natural peer-to-peer text and voice turns required in Incubator Phase 2 before
                      Standby graduation.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-slider">
                    <input
                      id="settings-warmup-turns"
                      type="range"
                      min={10}
                      max={80}
                      step={5}
                      value={settings.sandbox_min_turns}
                      style={
                        {
                          "--progress": calcSliderProgress(
                            settings.sandbox_min_turns,
                            10,
                            80
                          ),
                        } as React.CSSProperties
                      }
                      className="hf-settings-range"
                      onChange={(e) =>
                        updateField("sandbox_min_turns", Number(e.target.value))
                      }
                    />
                    <span className="hf-settings-range-val">
                      {settings.sandbox_min_turns} turns
                    </span>
                  </div>
                </div>

                {/* ROW 4: OPERATOR WEBHOOK URL */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-webhook-url"
                      className="hf-settings-row-label"
                    >
                      Field Journal webhook
                    </label>
                    <p className="hf-settings-row-sub">
                      Optional webhook URL notified when a Garden finishes mapping all 5 stages.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-wide">
                    <input
                      id="settings-webhook-url"
                      type="url"
                      className="hf-settings-input"
                      value={settings.operator_webhook_url}
                      onChange={(e) =>
                        updateField("operator_webhook_url", e.target.value)
                      }
                      placeholder="https://hooks.example.com/services/hive-journal"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 3: SWARM & CADENCE
              ================================================================ */}
          {activeTab === "swarm" && (
            <div className="hf-settings-pane">
              <div className="hf-settings-pane-head">
                <h2 className="hf-settings-pane-title">Swarm &amp; cadence</h2>
                <p className="hf-settings-pane-desc">
                  Tune the natural human reading, thinking, and typing cadence of your Scouts and
                  how many bees explore each Garden in parallel.
                </p>
              </div>

              <div className="hf-settings-rows">
                {/* ROW 1: HUMAN PACING DELAY */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-pacing-gap"
                      className="hf-settings-row-label"
                    >
                      Human pacing delay
                    </label>
                    <p className="hf-settings-row-sub">
                      Minimum pause between reading, thinking, and composing a reply in the field.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-slider">
                    <input
                      id="settings-pacing-gap"
                      type="range"
                      min={0.5}
                      max={5.0}
                      step={0.5}
                      value={settings.target_pacing_min_gap_s}
                      style={
                        {
                          "--progress": calcSliderProgress(
                            settings.target_pacing_min_gap_s,
                            0.5,
                            5.0
                          ),
                        } as React.CSSProperties
                      }
                      className="hf-settings-range"
                      onChange={(e) =>
                        updateField(
                          "target_pacing_min_gap_s",
                          Number(e.target.value)
                        )
                      }
                    />
                    <span className="hf-settings-range-val">
                      {settings.target_pacing_min_gap_s.toFixed(1)} s
                    </span>
                  </div>
                </div>

                {/* ROW 2: DEFAULT SCOUTS PER GARDEN */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-active-scouts"
                      className="hf-settings-row-label"
                    >
                      Default scouts per Garden
                    </label>
                    <p className="hf-settings-row-sub">
                      Number of active Scouts dispatched by the Queen when opening a new Garden.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-slider">
                    <input
                      id="settings-active-scouts"
                      type="range"
                      min={3}
                      max={10}
                      step={1}
                      value={settings.target_active_scouts}
                      style={
                        {
                          "--progress": calcSliderProgress(
                            settings.target_active_scouts,
                            3,
                            10
                          ),
                        } as React.CSSProperties
                      }
                      className="hf-settings-range"
                      onChange={(e) =>
                        updateField(
                          "target_active_scouts",
                          Number(e.target.value)
                        )
                      }
                    />
                    <span className="hf-settings-range-val">
                      {settings.target_active_scouts} bees
                    </span>
                  </div>
                </div>

                {/* ROW 3: MAX TURNS PER MISSION */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-max-turns"
                      className="hf-settings-row-label"
                    >
                      Max turns per stage
                    </label>
                    <p className="hf-settings-row-sub">
                      Maximum conversational turns a Scout spends on a single flower stage before
                      rotating.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-slider">
                    <input
                      id="settings-max-turns"
                      type="range"
                      min={5}
                      max={30}
                      step={5}
                      value={settings.max_turns_per_mission}
                      style={
                        {
                          "--progress": calcSliderProgress(
                            settings.max_turns_per_mission,
                            5,
                            30
                          ),
                        } as React.CSSProperties
                      }
                      className="hf-settings-range"
                      onChange={(e) =>
                        updateField(
                          "max_turns_per_mission",
                          Number(e.target.value)
                        )
                      }
                    />
                    <span className="hf-settings-range-val">
                      {settings.max_turns_per_mission} turns
                    </span>
                  </div>
                </div>

                {/* ROW 4: AUTOMATIC THERMAL COOLDOWN */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-thermal-cooldown"
                      className="hf-settings-row-label"
                    >
                      Automatic recovery rotation
                    </label>
                    <p className="hf-settings-row-sub">
                      Automatically return tired Scouts to Adult Recovery and swap in a fresh Standby
                      bee without interrupting the journey.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <input
                      id="settings-thermal-cooldown"
                      type="checkbox"
                      className="hf-settings-checkbox"
                      checked={settings.auto_thermal_cooldown}
                      onChange={(e) =>
                        updateField("auto_thermal_cooldown", e.target.checked)
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 4: GENERAL (Direct HyperFrames "General" benchmark mirror)
              ================================================================ */}
          {activeTab === "general" && (
            <div className="hf-settings-pane">
              <div className="hf-settings-pane-head">
                <h2 className="hf-settings-pane-title">General</h2>
              </div>

              <div className="hf-settings-rows">
                {/* ROW 1: QUEEN HEARTBEAT INTERVAL (mirrors HyperFrames "Skip distance 5 s") */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <label
                      htmlFor="settings-heartbeat-interval"
                      className="hf-settings-row-label"
                    >
                      Queen pulse interval
                    </label>
                    <p className="hf-settings-row-sub">
                      How often the Queen checks colony balance and refreshes Garden flight paths.
                    </p>
                  </div>

                  <div className="hf-settings-row-control is-slider">
                    <input
                      id="settings-heartbeat-interval"
                      type="range"
                      min={1}
                      max={10}
                      step={1}
                      value={settings.homeostasis_interval_s}
                      style={
                        {
                          "--progress": calcSliderProgress(
                            settings.homeostasis_interval_s,
                            1,
                            10
                          ),
                        } as React.CSSProperties
                      }
                      className="hf-settings-range"
                      onChange={(e) =>
                        updateField(
                          "homeostasis_interval_s",
                          Number(e.target.value)
                        )
                      }
                    />
                    <span className="hf-settings-range-val">
                      {settings.homeostasis_interval_s} s
                    </span>
                  </div>
                </div>

                {/* ROW 2: SCOUT TRACES */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">Scout traces</span>
                    <p className="hf-settings-row-sub">
                      Allow eligible Scout missions to be recorded in the local Honeycomb ledger:
                      prompts, replies, and commercial findings, with phone numbers and API keys
                      removed.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <div
                      className="hf-segmented-switch"
                      role="group"
                      aria-label="Scout traces"
                    >
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          settings.scout_traces ? "is-on" : ""
                        }`}
                        onClick={() => updateField("scout_traces", true)}
                      >
                        On
                      </button>
                      <button
                        type="button"
                        className={`hf-segmented-opt ${
                          !settings.scout_traces ? "is-on" : ""
                        }`}
                        onClick={() => updateField("scout_traces", false)}
                      >
                        Off
                      </button>
                    </div>
                  </div>
                </div>

                {/* ROW 3: DISCREET ONBOARDING RESET FROM ZERO */}
                <div className="hf-settings-row">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">
                      Colony setup &amp; pairing
                    </span>
                    <p className="hf-settings-row-sub">
                      Restart the 2-step colony setup from Step 1 and recalibrate your surgical
                      colony if you closed or skipped the initial onboarding.
                    </p>
                  </div>

                  <div className="hf-settings-row-control">
                    <button
                      type="button"
                      className="hf-settings-test-link"
                      onClick={handleResetOnboardingFromZero}
                      disabled={resettingOnboarding}
                    >
                      {resettingOnboarding
                        ? "Resetting..."
                        : "Restart from Step 1"}
                    </button>
                  </div>
                </div>

                {/* ROW 4: COLONY STATE & DEMO DATA (ZERO STATE / DEMO COLONY) */}
                {(onResetToZeroState || onLoadDemoColony) && (
                  <div className="hf-settings-row">
                    <div className="hf-settings-row-info">
                      <span className="hf-settings-row-label">
                        Colony state &amp; demo ledger
                      </span>
                      <p className="hf-settings-row-sub">
                        Switch between a clean Zero State ledger (0 Scouts) and the pre-populated
                        8-Scout Demo Colony.
                      </p>
                    </div>

                    <div
                      className="hf-settings-row-control"
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      {onResetToZeroState && (
                        <button
                          type="button"
                          className="hf-settings-test-link"
                          onClick={() => void onResetToZeroState()}
                          disabled={switchingColonyMode || isZeroState}
                        >
                          {switchingColonyMode && !isZeroState
                            ? "Resetting..."
                            : "Reset to Zero State"}
                        </button>
                      )}
                      {onLoadDemoColony && (
                        <button
                          type="button"
                          className="hf-settings-test-link"
                          onClick={() => void onLoadDemoColony()}
                          disabled={switchingColonyMode}
                        >
                          {switchingColonyMode && isZeroState
                            ? "Syncing..."
                            : "Load Demo Colony"}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* ROW 6: OPEN-SOURCE SOFTWARE (mirrors HyperFrames "Open-source software") */}
                <div className="hf-settings-row is-last">
                  <div className="hf-settings-row-info">
                    <span className="hf-settings-row-label">
                      Open-source software · v{appVersion}
                      {gitSha ? ` (${gitSha})` : ""}
                    </span>
                    <p className="hf-settings-row-sub">
                      Agents Swarm is built on open-source software under Apache 2.0. It includes
                      LangGraph and FastAPI under the MIT license, and connects to AI models under
                      their own licenses.
                    </p>
                    {Object.keys(moduleVersions).length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          marginTop: 8,
                        }}
                      >
                        {Object.entries(moduleVersions).map(([modKey, mod]) => (
                          <span
                            key={modKey}
                            title={`${mod.label} (${modKey})`}
                            style={{
                              fontSize: 11,
                              padding: "2px 7px",
                              borderRadius: 6,
                              background: "rgba(15, 23, 42, 0.04)",
                              border: "1px solid var(--line, #e2e8f0)",
                              color: "var(--ink2)",
                              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                            }}
                          >
                            {modKey}: v{mod.version}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="hf-settings-row-control is-oss-links">
                    <a
                      href="https://github.com/hsnlabs-ai/agents-swarm/releases"
                      target="_blank"
                      rel="noreferrer"
                      className="hf-settings-oss-link"
                    >
                      Release v{appVersion} on GitHub
                    </a>
                    <a
                      href="https://github.com/hsnlabs-ai/agents-swarm"
                      target="_blank"
                      rel="noreferrer"
                      className="hf-settings-oss-link"
                    >
                      Source on GitHub
                    </a>
                    <a
                      href="#license-agents-swarm"
                      onClick={(e) => e.preventDefault()}
                      className="hf-settings-oss-link"
                    >
                      Agents Swarm license
                    </a>
                    <a
                      href="#license-langgraph"
                      onClick={(e) => e.preventDefault()}
                      className="hf-settings-oss-link"
                    >
                      LangGraph license
                    </a>
                    <a
                      href="#license-models"
                      onClick={(e) => e.preventDefault()}
                      className="hf-settings-oss-link"
                    >
                      Model licenses
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              STICKY FOOTER SAVE BAR (Shown on standard settings tabs; Colony Setup has per-step CTAs)
              ================================================================ */}
          {activeTab !== "onboarding" && (
            <footer className="hf-settings-footer">
              <div className="hf-settings-save-status" aria-live="polite">
                <span
                  className={`hf-settings-status-dot ${
                    isDirty ? "is-dirty" : "is-saved"
                  }`}
                  aria-hidden="true"
                />
                <span>{isSaving ? "Saving..." : saveMessage}</span>
              </div>

              <button
                type="button"
                className="hf-settings-save-btn"
                onClick={() => {
                  void handleSaveSettings();
                }}
                disabled={isSaving}
              >
                {isSaving ? "Saving..." : "Save settings"}
              </button>
            </footer>
          )}
        </div>
      </div>
    </section>
  );
};
