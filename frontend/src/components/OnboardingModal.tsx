import React, { useCallback, useEffect, useState } from "react";
import {
  BotanicalFlowerGlyph,
  HoneycombHiveGlyph,
  ScoutBeeGlyph,
} from "./FrameyCursor";

export interface OnboardingScoutStatus {
  scout_id: string;
  ui_id: string;
  name: string;
  display_name?: string;
  role: string;
  persona_title?: string;
  state: string;
  warmup_turns?: number;
  wa_status: string;
  waha_url?: string;
  waha_session?: string;
  wa_number?: string | null;
  wa_phone?: string | null;
  push_name?: string | null;
  qr_data_url?: string | null;
  last_error?: string | null;
}

export interface OnboardingChecklistItem {
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  done: boolean;
  status_label: string;
  status_badge?: string;
}

export interface OnboardingStatusResponse {
  gemini_configured: boolean;
  masked_gemini_key: string;
  gemini_key_masked?: string;
  genai_model_flash: string;
  genai_model_pro: string;
  transport_mode: string;
  waha_online?: boolean;
  waha_base_url?: string;
  waha_api_key_configured?: boolean;
  bridge_online: boolean;
  bridge_url: string;
  connected_whatsapp_count: number;
  lu_magalu_whatsapp_number: string;
  bypass_proxy_guard_local: boolean;
  live_jitter_sleep_scale: number;
  scouts: OnboardingScoutStatus[];
  checklist: OnboardingChecklistItem[];
}

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStatusUpdated: (status: OnboardingStatusResponse) => void;
  onLaunchSwarmInGarden: () => Promise<void>;
  resetTrigger?: number;
}

type WizardStepId = 1 | 2 | 3 | 4 | 5;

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

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  onClose,
  onStatusUpdated,
  onLaunchSwarmInGarden,
  resetTrigger = 0,
}) => {
  const [activeStep, setActiveStep] = useState<WizardStepId>(1);
  const [resettingWizard, setResettingWizard] = useState<boolean>(false);
  const [status, setStatus] = useState<OnboardingStatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  // Step 2: Gemini Key state
  const [apiKeyInput, setApiKeyInput] = useState<string>("");
  const [modelFlash, setModelFlash] = useState<string>("gemini-flash-latest");
  const [modelPro, setModelPro] = useState<string>("gemini-pro-latest");
  const [testingGemini, setTestingGemini] = useState<boolean>(false);
  const [geminiTestResult, setGeminiTestResult] = useState<{
    ok: boolean;
    model: string;
    sample_reply: string;
    latency_ms: number;
    error?: string | null;
  } | null>(null);

  // Step 3: WhatsApp QR pairing state
  const [connectingScoutId, setConnectingScoutId] = useState<string | null>(
    null
  );
  const [fastTracking, setFastTracking] = useState<boolean>(false);

  // Step 4: Target & Safety state
  const [luNumber, setLuNumber] = useState<string>("");
  const [transportMode, setTransportMode] = useState<string>("LIVE_WHATSAPP");
  const [jitterScale, setJitterScale] = useState<number>(0.35);
  const [bypassProxy, setBypassProxy] = useState<boolean>(true);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);

  // Step 5: First Live Test with Target Channel
  const [testScoutId, setTestScoutId] = useState<string>("Scout-001");
  const [customTestMessage, setCustomTestMessage] = useState<string>(
    "Olá! Tudo bem? Gostaria de tirar uma dúvida sobre os produtos e condições disponíveis hoje."
  );
  const [runningLuTest, setRunningLuTest] = useState<boolean>(false);
  const [luTestResult, setLuTestResult] = useState<{
    ok: boolean;
    mode: string;
    scout_name: string;
    target_number: string;
    prompt_sent: string;
    response_received: string;
    ws_ping_ms: number;
    raw_rtt_ms: number;
    error?: string | null;
  } | null>(null);
  const [launchingSwarm, setLaunchingSwarm] = useState<boolean>(false);

  const fetchOnboardingStatus = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch("/api/onboarding/status");
      if (!res.ok) return;
      const data = await safeJson<OnboardingStatusResponse>(res);
      if (!data) return;
      setStatus(data);
      onStatusUpdated(data);
      if (data.genai_model_flash) {
        const rawFlash = data.genai_model_flash.trim();
        setModelFlash(
          rawFlash.startsWith("gemini-1.") || rawFlash.startsWith("gemini-2.")
            ? "gemini-flash-latest"
            : rawFlash
        );
      }
      if (data.genai_model_pro) {
        const rawPro = data.genai_model_pro.trim();
        setModelPro(
          rawPro.startsWith("gemini-1.") || rawPro.startsWith("gemini-2.")
            ? "gemini-pro-latest"
            : rawPro
        );
      }
      if (data.lu_magalu_whatsapp_number) {
        setLuNumber(data.lu_magalu_whatsapp_number);
      }
      if (data.transport_mode) {
        setTransportMode(data.transport_mode);
      }
      setJitterScale(data.live_jitter_sleep_scale ?? 0.35);
      setBypassProxy(data.bypass_proxy_guard_local ?? true);
    } catch {
      // Ignore offline fetch error
    } finally {
      setLoading(false);
    }
  }, [onStatusUpdated]);

  const handleResetOnboarding = useCallback(async () => {
    setResettingWizard(true);
    setActiveStep(1);
    setGeminiTestResult(null);
    setLuTestResult(null);
    try {
      const res = await apiFetch("/api/onboarding/reset", { method: "POST" });
      if (res.ok) {
        const data = await safeJson<OnboardingStatusResponse>(res);
        if (data) {
          setStatus(data);
          onStatusUpdated(data);
        } else {
          await fetchOnboardingStatus();
        }
      } else {
        await fetchOnboardingStatus();
      }
    } catch {
      await fetchOnboardingStatus();
    } finally {
      setResettingWizard(false);
    }
  }, [fetchOnboardingStatus, onStatusUpdated]);

  useEffect(() => {
    if (resetTrigger > 0) {
      void handleResetOnboarding();
    }
  }, [resetTrigger, handleResetOnboarding]);

  useEffect(() => {
    if (isOpen) {
      void fetchOnboardingStatus();
    }
  }, [isOpen, fetchOnboardingStatus]);

  // Poll WhatsApp status every 2.5s when on Step 3 or while any scout is QR_READY / CONNECTING
  useEffect(() => {
    if (!isOpen) return;
    const hasPendingQr = status?.scouts.some(
      (s) => s.wa_status === "QR_READY" || s.wa_status === "CONNECTING"
    );
    if (activeStep !== 3 && !hasPendingQr) return;

    const timer = window.setInterval(() => {
      void fetchOnboardingStatus();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isOpen, activeStep, status, fetchOnboardingStatus]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleTestAndSaveGemini = async () => {
    setTestingGemini(true);
    setGeminiTestResult(null);
    try {
      const res = await apiFetch("/api/onboarding/test-gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gemini_api_key: apiKeyInput.trim(),
          model_flash: modelFlash,
          model_pro: modelPro,
        }),
      });
      const data = await safeJson<{
        ok: boolean;
        model: string;
        sample_reply: string;
        latency_ms: number;
        error?: string | null;
      }>(res);
      if (data) {
        setGeminiTestResult(data);
        if (data.ok) {
          setApiKeyInput("");
          await fetchOnboardingStatus();
        }
      } else {
        setGeminiTestResult({
          ok: false,
          model: modelFlash,
          sample_reply: "",
          latency_ms: 0,
          error: `HTTP ${res.status} — Could not parse server response`,
        });
      }
    } catch (err) {
      setGeminiTestResult({
        ok: false,
        model: modelFlash,
        sample_reply: "",
        latency_ms: 0,
        error: String(err),
      });
    } finally {
      setTestingGemini(false);
    }
  };

  const handleConnectScoutQr = async (
    scoutId: string,
    resetSession = false
  ) => {
    setConnectingScoutId(scoutId);
    try {
      await apiFetch(
        `/api/onboarding/whatsapp/${encodeURIComponent(scoutId)}/connect`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reset: resetSession }),
        }
      );
      await fetchOnboardingStatus();
    } finally {
      setConnectingScoutId(null);
    }
  };

  const handleDisconnectScoutQr = async (scoutId: string) => {
    setConnectingScoutId(scoutId);
    try {
      await apiFetch(
        `/api/onboarding/whatsapp/${encodeURIComponent(scoutId)}/disconnect`,
        {
          method: "POST",
        }
      );
      await fetchOnboardingStatus();
    } finally {
      setConnectingScoutId(null);
    }
  };

  const handleFastTrackStandby = async () => {
    setFastTracking(true);
    try {
      const res = await apiFetch("/api/onboarding/fast-track-standby", {
        method: "POST",
      });
      if (res.ok) {
        await fetchOnboardingStatus();
      }
    } finally {
      setFastTracking(false);
    }
  };

  const handleSaveTargetConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await apiFetch("/api/onboarding/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lu_magalu_whatsapp_number: luNumber,
          transport_mode: transportMode,
          live_jitter_sleep_scale: jitterScale,
          bypass_proxy_guard_local: bypassProxy,
          genai_model_flash: modelFlash,
          genai_model_pro: modelPro,
          persist_env: true,
        }),
      });
      if (res.ok) {
        const updated = await safeJson<OnboardingStatusResponse>(res);
        if (updated) {
          setStatus(updated);
          onStatusUpdated(updated);
        }
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunLuTest = async () => {
    setRunningLuTest(true);
    setLuTestResult(null);
    try {
      const res = await apiFetch("/api/onboarding/test-lu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scout_id: testScoutId,
          custom_message: customTestMessage,
          target_number: luNumber,
        }),
      });
      const data = await safeJson<{
        ok: boolean;
        mode: string;
        scout_name: string;
        target_number: string;
        prompt_sent: string;
        response_received: string;
        ws_ping_ms: number;
        raw_rtt_ms: number;
        error?: string | null;
      }>(res);
      if (data) {
        setLuTestResult(data);
        await fetchOnboardingStatus();
      }
    } catch (err) {
      setLuTestResult({
        ok: false,
        mode: "ERROR",
        scout_name: testScoutId,
        target_number: luNumber,
        prompt_sent: customTestMessage,
        response_received: "",
        ws_ping_ms: 0,
        raw_rtt_ms: 0,
        error: String(err),
      });
    } finally {
      setRunningLuTest(false);
    }
  };

  const handleLaunchSwarm = async () => {
    setLaunchingSwarm(true);
    try {
      await onLaunchSwarmInGarden();
      onClose();
    } finally {
      setLaunchingSwarm(false);
    }
  };

  const doneCount = status?.checklist.filter((c) => c.done).length ?? 1;
  const totalCount = status?.checklist.length ?? 5;

  const steps: { id: WizardStepId; label: string; short: string }[] = [
    { id: 1, label: "1. Checklist", short: "Overview" },
    { id: 2, label: "2. Gemini Key", short: "AI Brain" },
    { id: 3, label: "3. WhatsApp QR", short: "Scouts Pairing" },
    { id: 4, label: "4. Target Guard", short: "Target Number" },
    { id: 5, label: "5. Live Test", short: "Launch Swarm" },
  ];

  return (
    <div
      className="hf-modal-backdrop"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(25, 25, 24, 0.48)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1200,
        padding: 20,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-modal-title"
        className="hf-modal-surface"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 880,
          maxHeight: "90vh",
          background: "#FAF9F5",
          border: "1px solid rgba(25, 25, 24, 0.14)",
          borderRadius: 16,
          boxShadow: "0 24px 60px rgba(25, 25, 24, 0.22)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* HEADER */}
        <div
          style={{
            padding: "18px 24px",
            background: "#FFFFFF",
            borderBottom: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <HoneycombHiveGlyph size={24} />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <h2
                  id="onboarding-modal-title"
                  style={{
                    margin: 0,
                    fontSize: 18,
                    fontWeight: 700,
                    color: "var(--ink)",
                  }}
                >
                  Hive System Onboarding & Live WhatsApp Setup
                </h2>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 9px",
                    borderRadius: 999,
                    background:
                      doneCount >= 4
                        ? "rgba(0, 122, 83, 0.12)"
                        : "rgba(217, 119, 6, 0.14)",
                    color: doneCount >= 4 ? "#005A3C" : "#B45309",
                  }}
                >
                  {doneCount}/{totalCount} Ready
                </span>
              </div>
              <p
                style={{
                  margin: "2px 0 0 0",
                  fontSize: 12.5,
                  color: "var(--ink2)",
                }}
              >
                Configure your Gemini API key, pair Scout WhatsApp numbers via
                QR Code, and run a live test with your target WhatsApp channel.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              onClick={() => void handleResetOnboarding()}
              disabled={resettingWizard}
              title="Restart Onboarding from Step 1"
              style={{
                height: 32,
                padding: "0 11px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "#FAF9F5",
                color: "var(--ink2)",
                fontWeight: 600,
                fontSize: 11.5,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M2.5 8A5.5 5.5 0 1 1 4.1 11.9M2.5 12.5V8.5H6.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{resettingWizard ? "Resetting..." : "Start from Step 1"}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Onboarding Modal"
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "#FAF9F5",
                color: "var(--ink)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              X
            </button>
          </div>
        </div>

        {/* STEP NAVIGATION TABS */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(5, 1fr)",
            gap: 8,
            padding: "12px 24px",
            background: "#F3F1EC",
            borderBottom: "1px solid var(--line)",
          }}
        >
          {steps.map((st) => {
            const isActive = activeStep === st.id;
            const checkItem = status?.checklist[st.id - 1];
            const isDone = checkItem?.done ?? false;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setActiveStep(st.id)}
                style={{
                  padding: "9px 10px",
                  borderRadius: 10,
                  border: isActive
                    ? "1.5px solid #007A53"
                    : "1px solid rgba(25, 25, 24, 0.1)",
                  background: isActive ? "#FFFFFF" : "rgba(255, 255, 255, 0.55)",
                  textAlign: "left",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 12,
                    fontWeight: 700,
                    color: isActive ? "#007A53" : "var(--ink)",
                  }}
                >
                  <span>{st.label}</span>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background: isDone ? "#007A53" : "#D97706",
                    }}
                  />
                </div>
                <span style={{ fontSize: 11, color: "var(--ink3)" }}>
                  {st.short}
                </span>
              </button>
            );
          })}
        </div>

        {/* BODY CONTENT */}
        <div
          style={{
            padding: "22px 24px",
            overflowY: "auto",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {/* ================================================================
              STEP 1: CHECKLIST OVERVIEW
              ================================================================ */}
          {activeStep === 1 && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 16px",
                  borderRadius: 12,
                  background: "#FFFFFF",
                  border: "1px solid var(--line)",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    Operational Checklist — Pre-Flight Status
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--ink2)" }}>
                    Complete the steps below to switch the Hive from offline
                    simulation to live WhatsApp missions against your target channel.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchOnboardingStatus()}
                  disabled={loading}
                  style={{
                    padding: "7px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    background: "#FAF9F5",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {loading ? "Refreshing..." : "Refresh Status"}
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {(status?.checklist ?? []).map((item, idx) => {
                  const targetStep = (idx + 1) as WizardStepId;
                  return (
                    <div
                      key={item.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 14,
                        padding: "14px 16px",
                        borderRadius: 12,
                        background: "#FFFFFF",
                        border: item.done
                          ? "1.5px solid rgba(0, 122, 83, 0.35)"
                          : "1px solid var(--line)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <div
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 999,
                            background: item.done
                              ? "rgba(0, 122, 83, 0.14)"
                              : "rgba(217, 119, 6, 0.14)",
                            color: item.done ? "#005A3C" : "#B45309",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 700,
                            fontSize: 12,
                            flexShrink: 0,
                          }}
                        >
                          {item.done ? "OK" : idx + 1}
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                            {item.title}
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: "var(--ink2)",
                              marginTop: 2,
                            }}
                          >
                            {item.subtitle}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "3px 9px",
                            borderRadius: 999,
                            background: item.done
                              ? "rgba(0, 122, 83, 0.12)"
                              : "rgba(217, 119, 6, 0.14)",
                            color: item.done ? "#005A3C" : "#B45309",
                          }}
                        >
                          {item.status_label}
                        </span>
                        {targetStep > 1 && (
                          <button
                            type="button"
                            onClick={() => setActiveStep(targetStep)}
                            style={{
                              padding: "6px 12px",
                              borderRadius: 8,
                              border: "1px solid rgba(0, 122, 83, 0.28)",
                              background: "rgba(0, 122, 83, 0.08)",
                              color: "#005A3C",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Configure
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* ================================================================
              STEP 2: GEMINI API KEY (GOOGLE AI STUDIO)
              ================================================================ */}
          {activeStep === 2 && (
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                  Google AI Studio — Gemini API Key
                </h3>
                <p
                  style={{
                    margin: "4px 0 0 0",
                    fontSize: 12.5,
                    color: "var(--ink2)",
                  }}
                >
                  Paste your Gemini API Key so the Queen and Scouts generate
                  natural Portuguese consumer prompts and analyze target channel
                  responses in real time.
                </p>
              </div>

              {status?.gemini_configured && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "rgba(0, 122, 83, 0.08)",
                    border: "1px solid rgba(0, 122, 83, 0.25)",
                    fontSize: 12.5,
                    color: "#005A3C",
                    fontWeight: 600,
                  }}
                >
                  Active Key Configured: {status.masked_gemini_key || "Verified"}{" "}
                  · Scouts Model: {status.genai_model_flash}
                </div>
              )}

              <div className="hf-field-group">
                <label className="hf-field-label" htmlFor="onboarding-api-key">
                  Gemini API Key (AIzaSy...)
                </label>
                <input
                  id="onboarding-api-key"
                  type="password"
                  className="hf-clean-input"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    status?.gemini_configured
                      ? "Paste new key to replace current key, or click Verify below..."
                      : "AIzaSy..."
                  }
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 12,
                }}
              >
                <div className="hf-field-group">
                  <label className="hf-field-label" htmlFor="model-flash-select">
                    Scout Conversational Model (Fast)
                  </label>
                  <select
                    id="model-flash-select"
                    className="hf-clean-input"
                    value={modelFlash}
                    onChange={(e) => setModelFlash(e.target.value)}
                  >
                    <option value="gemini-flash-latest">
                      gemini-flash-latest (Always Latest · Recommended)
                    </option>
                    <option value="gemini-3.8-flash">
                      gemini-3.8-flash (Scout Multimodal)
                    </option>
                    <option value="gemini-flash-lite-latest">
                      gemini-flash-lite-latest (High-Speed Warmup)
                    </option>
                  </select>
                </div>

                <div className="hf-field-group">
                  <label className="hf-field-label" htmlFor="model-pro-select">
                    Queen & Inspector Model (Reasoning)
                  </label>
                  <select
                    id="model-pro-select"
                    className="hf-clean-input"
                    value={modelPro}
                    onChange={(e) => setModelPro(e.target.value)}
                  >
                    <option value="gemini-pro-latest">
                      gemini-pro-latest (Always Latest · Recommended)
                    </option>
                    <option value="gemini-3.1-pro-preview">
                      gemini-3.1-pro-preview (Queen Deep Synthesis)
                    </option>
                    <option value="gemini-flash-latest">
                      gemini-flash-latest (Fast Fallback)
                    </option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button
                  type="button"
                  className="hf-cta-btn"
                  style={{ width: "auto", padding: "10px 20px" }}
                  onClick={() => void handleTestAndSaveGemini()}
                  disabled={testingGemini}
                >
                  {testingGemini
                    ? "Verifying with Google AI Studio..."
                    : "Verify & Save Gemini Key"}
                </button>
              </div>

              {geminiTestResult && (
                <div
                  style={{
                    padding: "12px 16px",
                    borderRadius: 10,
                    background: geminiTestResult.ok
                      ? "rgba(0, 122, 83, 0.08)"
                      : "rgba(220, 38, 38, 0.08)",
                    border: geminiTestResult.ok
                      ? "1px solid rgba(0, 122, 83, 0.28)"
                      : "1px solid rgba(220, 38, 38, 0.28)",
                    fontSize: 12.5,
                  }}
                >
                  <div
                    style={{
                      fontWeight: 700,
                      color: geminiTestResult.ok ? "#005A3C" : "#991B1B",
                    }}
                  >
                    {geminiTestResult.ok
                      ? `Connected (${geminiTestResult.model} · ${geminiTestResult.latency_ms}ms)`
                      : `Connection Failed (${geminiTestResult.model})`}
                  </div>
                  {geminiTestResult.sample_reply && (
                    <div style={{ marginTop: 4, color: "var(--ink)" }}>
                      Sample Scout Utterance: &ldquo;
                      {geminiTestResult.sample_reply}&rdquo;
                    </div>
                  )}
                  {geminiTestResult.error && (
                    <div style={{ marginTop: 4, color: "#991B1B" }}>
                      {geminiTestResult.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ================================================================
              STEP 3: MULTI-SCOUT WHATSAPP QR PAIRING (1 PER SCOUT)
              ================================================================ */}
          {activeStep === 3 && (
            <>
              <div
                style={{
                  padding: "14px 16px",
                  borderRadius: 12,
                  background: status?.bridge_online
                    ? "rgba(0, 122, 83, 0.08)"
                    : "rgba(217, 119, 6, 0.12)",
                  border: status?.bridge_online
                    ? "1px solid rgba(0, 122, 83, 0.28)"
                    : "1px solid rgba(217, 119, 6, 0.32)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 14,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 13.5,
                      color: status?.bridge_online ? "#005A3C" : "#B45309",
                    }}
                  >
                    {status?.bridge_online
                      ? `WAHA (WhatsApp HTTP API) Online (${
                          status.waha_base_url ?? status.bridge_url
                        }) · ${status.connected_whatsapp_count} Scout(s) Paired`
                      : `WAHA (WhatsApp HTTP API) Offline (${
                          status?.waha_base_url ??
                          status?.bridge_url ??
                          "http://localhost:3000"
                        })`}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--ink2)",
                      marginTop: 2,
                    }}
                  >
                    {status?.bridge_online
                      ? "Click 'Connect QR Code' below (or open any Scout bee in the map to authenticate its QR Code individually inside its profile)."
                      : "Start WAHA in Docker: docker compose -f docker-compose.waha.yml up -d (or run ./start_all.sh)"}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleFastTrackStandby()}
                  disabled={fastTracking}
                  style={{
                    padding: "7px 12px",
                    borderRadius: 8,
                    border: "1px solid rgba(0, 122, 83, 0.3)",
                    background: "#FFFFFF",
                    color: "#005A3C",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {fastTracking
                    ? "Promoting..."
                    : "Fast-Track All Scouts to Standby"}
                </button>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))",
                  gap: 12,
                }}
              >
                {(status?.scouts ?? []).slice(0, 6).map((sc) => {
                  const isConnected = sc.wa_status === "CONNECTED";
                  const isQrReady = sc.wa_status === "QR_READY";
                  const isBusy = connectingScoutId === sc.scout_id;
                  return (
                    <div
                      key={sc.scout_id}
                      style={{
                        background: "#FFFFFF",
                        border: isConnected
                          ? "1.5px solid #007A53"
                          : "1px solid var(--line)",
                        borderRadius: 12,
                        padding: 14,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 10,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontWeight: 700,
                              fontSize: 14,
                            }}
                          >
                            <ScoutBeeGlyph
                              size={18}
                              mood="focused"
                              carryingPollen={isConnected}
                            />
                            <span>
                              {sc.name} · {sc.role}
                            </span>
                          </div>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: isConnected
                                ? "rgba(0, 122, 83, 0.12)"
                                : isQrReady
                                ? "rgba(217, 119, 6, 0.14)"
                                : "rgba(25, 25, 24, 0.07)",
                              color: isConnected
                                ? "#005A3C"
                                : isQrReady
                                ? "#B45309"
                                : "var(--ink2)",
                            }}
                          >
                            {sc.wa_status}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: 11.5,
                            color: "var(--ink3)",
                            marginTop: 4,
                          }}
                        >
                          State: {sc.state} · Session:{" "}
                          {sc.waha_session || "default"}
                          {sc.wa_number ? ` · +${sc.wa_number}` : ""}
                        </div>

                        {sc.qr_data_url && !isConnected && (
                          <div
                            style={{
                              marginTop: 10,
                              padding: 10,
                              background: "#FAF9F5",
                              borderRadius: 10,
                              border: "1px solid var(--line)",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            <img
                              src={sc.qr_data_url}
                              alt={`WhatsApp QR Code for ${sc.name}`}
                              style={{
                                width: 176,
                                height: 176,
                                borderRadius: 8,
                              }}
                            />
                            <span
                              style={{
                                fontSize: 11,
                                color: "var(--ink2)",
                                textAlign: "center",
                              }}
                            >
                              Scan on WhatsApp &rarr; Linked Devices
                            </span>
                          </div>
                        )}

                        {sc.last_error && (
                          <div
                            style={{
                              marginTop: 8,
                              fontSize: 11,
                              color: "#991B1B",
                              background: "rgba(220, 38, 38, 0.06)",
                              padding: "6px 8px",
                              borderRadius: 6,
                            }}
                          >
                            {sc.last_error}
                          </div>
                        )}
                      </div>

                      <div style={{ display: "flex", gap: 8 }}>
                        {!isConnected ? (
                          <button
                            type="button"
                            onClick={() =>
                              void handleConnectScoutQr(sc.scout_id, false)
                            }
                            disabled={isBusy}
                            style={{
                              flex: 1,
                              padding: "8px 10px",
                              borderRadius: 8,
                              border: "1px solid rgba(0, 122, 83, 0.3)",
                              background: "rgba(0, 122, 83, 0.09)",
                              color: "#005A3C",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {isBusy
                              ? "Requesting QR..."
                              : isQrReady
                              ? "Refresh QR Code"
                              : "Connect QR Code"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void handleDisconnectScoutQr(sc.scout_id)
                            }
                            disabled={isBusy}
                            style={{
                              flex: 1,
                              padding: "8px 10px",
                              borderRadius: 8,
                              border: "1px solid var(--line)",
                              background: "#FAF9F5",
                              color: "var(--ink2)",
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Disconnect Session
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* ================================================================
              STEP 4: TARGET ALLOWLIST & HUMAN JITTER GUARD
              ================================================================ */}
          {activeStep === 4 && (
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                  Target Allowlist Guard & Human Jitter Cadence
                </h3>
                <p
                  style={{
                    margin: "4px 0 0 0",
                    fontSize: 12.5,
                    color: "var(--ink2)",
                  }}
                >
                  Because you are pairing real WhatsApp numbers, the Hive
                  enforces a strict Target Allowlist: Scouts can ONLY send
                  messages to the target number configured below.
                </p>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 14,
                }}
              >
                <div className="hf-field-group">
                  <label className="hf-field-label" htmlFor="lu-number-input">
                    Target WhatsApp Number (Country + Area + Number)
                  </label>
                  <input
                    id="lu-number-input"
                    type="text"
                    className="hf-clean-input"
                    value={luNumber}
                    onChange={(e) => setLuNumber(e.target.value)}
                    placeholder="e.g. 5511999999999"
                  />
                  <span style={{ fontSize: 11, color: "var(--ink3)" }}>
                    Enter the destination WhatsApp number that Scouts are allowed to contact.
                  </span>
                </div>

                <div className="hf-field-group">
                  <label
                    className="hf-field-label"
                    htmlFor="transport-mode-select"
                  >
                    Hive Transport Mode
                  </label>
                  <select
                    id="transport-mode-select"
                    className="hf-clean-input"
                    value={transportMode}
                    onChange={(e) => setTransportMode(e.target.value)}
                  >
                    <option value="LIVE_WHATSAPP">
                      LIVE_WHATSAPP (Real WAHA — WhatsApp HTTP API)
                    </option>
                    <option value="SIMULATED">
                      SIMULATED (Offline Deterministic Sandbox)
                    </option>
                  </select>
                </div>
              </div>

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
                    htmlFor="jitter-scale-select"
                  >
                    Human Jitter Cadence (Reading & Composing Presence)
                  </label>
                  <select
                    id="jitter-scale-select"
                    className="hf-clean-input"
                    value={String(jitterScale)}
                    onChange={(e) => setJitterScale(Number(e.target.value))}
                  >
                    <option value="0.35">
                      0.35x — Fast Local Test (~2-4s composing delay)
                    </option>
                    <option value="0.65">
                      0.65x — Balanced Human Pacing (~4-8s delay)
                    </option>
                    <option value="1.0">
                      1.00x — Full Biomimetic Poisson Cadence
                    </option>
                  </select>
                </div>

                <div className="hf-field-group">
                  <label className="hf-field-label">
                    Local Network & Proxy Guard
                  </label>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--line)",
                      background: "#FAF9F5",
                      fontSize: 12.5,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={bypassProxy}
                      onChange={(e) => setBypassProxy(e.target.checked)}
                      style={{ accentColor: "#007A53", width: 15, height: 15 }}
                    />
                    <span>
                      Allow direct local Wi-Fi / 4G connection (bypass sticky
                      residential proxy check for first tests)
                    </span>
                  </label>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="hf-cta-btn"
                  style={{ width: "auto", padding: "10px 20px" }}
                  onClick={() => void handleSaveTargetConfig()}
                  disabled={savingConfig}
                >
                  {savingConfig
                    ? "Saving Configuration..."
                    : "Save Target & Guard Settings"}
                </button>
              </div>
            </div>
          )}

          {/* ================================================================
              STEP 5: FIRST LIVE TEST WITH TARGET CHANNEL & SWARM LAUNCH
              ================================================================ */}
          {activeStep === 5 && (
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                gap: 16,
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
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                    First Handshake Test — Talk to Target Channel on WhatsApp
                  </h3>
                  <p
                    style={{
                      margin: "4px 0 0 0",
                      fontSize: 12.5,
                      color: "var(--ink2)",
                    }}
                  >
                    Send a real opening turn from a Scout to your configured target (+
                    {luNumber || "target"}), verify the reply and RTT latency, and launch
                    the full Swarm in the Garden.
                  </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <BotanicalFlowerGlyph size={18} variant="search" mapped />
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color:
                        (status?.connected_whatsapp_count ?? 0) > 0
                          ? "#005A3C"
                          : "#B45309",
                    }}
                  >
                    {(status?.connected_whatsapp_count ?? 0) > 0
                      ? `Live WhatsApp Active (${status?.connected_whatsapp_count} Scout paired)`
                      : "Simulated Fallback Mode (Connect QR in Step 3 for live WhatsApp)"}
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "220px 1fr",
                  gap: 12,
                }}
              >
                <div className="hf-field-group">
                  <label className="hf-field-label" htmlFor="test-scout-select">
                    Active Scout
                  </label>
                  <select
                    id="test-scout-select"
                    className="hf-clean-input"
                    value={testScoutId}
                    onChange={(e) => setTestScoutId(e.target.value)}
                  >
                    {(status?.scouts ?? []).map((s) => (
                      <option key={s.scout_id} value={s.name}>
                        {s.name} ({s.role}) —{" "}
                        {s.wa_status === "CONNECTED" ? "LIVE WA" : s.state}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="hf-field-group">
                  <label
                    className="hf-field-label"
                    htmlFor="test-message-input"
                  >
                    Opening Message to Target Channel (Leave blank for Gemini
                    auto-generation)
                  </label>
                  <input
                    id="test-message-input"
                    type="text"
                    className="hf-clean-input"
                    value={customTestMessage}
                    onChange={(e) => setCustomTestMessage(e.target.value)}
                    placeholder="Olá! Gostaria de tirar uma dúvida sobre um produto..."
                  />
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  className="hf-cta-btn"
                  style={{ width: "auto", padding: "10px 20px" }}
                  onClick={() => void handleRunLuTest()}
                  disabled={runningLuTest}
                >
                  {runningLuTest
                    ? "Sending & Waiting for Target Reply..."
                    : "1. Send Test Message to Target Channel"}
                </button>

                <button
                  type="button"
                  onClick={() => void handleLaunchSwarm()}
                  disabled={launchingSwarm}
                  style={{
                    padding: "10px 20px",
                    borderRadius: 10,
                    border: "1.5px solid #007A53",
                    background: "rgba(0, 122, 83, 0.1)",
                    color: "#005A3C",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  {launchingSwarm
                    ? "Dispatching Swarm..."
                    : "2. Launch Full Swarm in Garden"}
                </button>
              </div>

              {luTestResult && (
                <div
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    background: luTestResult.ok
                      ? "rgba(0, 122, 83, 0.06)"
                      : "rgba(220, 38, 38, 0.06)",
                    border: luTestResult.ok
                      ? "1.5px solid rgba(0, 122, 83, 0.3)"
                      : "1.5px solid rgba(220, 38, 38, 0.3)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    fontSize: 12.5,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontWeight: 700,
                      color: luTestResult.ok ? "#005A3C" : "#991B1B",
                    }}
                  >
                    <span>
                      {luTestResult.ok
                        ? `Handshake Completed via ${luTestResult.mode}`
                        : `Handshake Failed (${luTestResult.mode})`}
                    </span>
                    {luTestResult.ok && (
                      <span>
                        RTT: {luTestResult.raw_rtt_ms}ms · WS Ping:{" "}
                        {luTestResult.ws_ping_ms}ms
                      </span>
                    )}
                  </div>

                  <div>
                    <strong>{luTestResult.scout_name} sent:</strong> &ldquo;
                    {luTestResult.prompt_sent}&rdquo;
                  </div>

                  {luTestResult.response_received && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 8,
                        background: "#FFFFFF",
                        border: "1px solid var(--line)",
                        color: "var(--ink)",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      <strong>
                        Target Channel ({luTestResult.target_number}):
                      </strong>{" "}
                      {luTestResult.response_received}
                    </div>
                  )}

                  {luTestResult.error && (
                    <div style={{ color: "#991B1B" }}>{luTestResult.error}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div
          style={{
            padding: "14px 24px",
            background: "#FFFFFF",
            borderTop: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <button
            type="button"
            onClick={() =>
              setActiveStep((prev) =>
                prev > 1 ? ((prev - 1) as WizardStepId) : prev
              )
            }
            disabled={activeStep === 1}
            style={{
              padding: "8px 14px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "#FAF9F5",
              color: activeStep === 1 ? "var(--ink3)" : "var(--ink)",
              fontWeight: 600,
              fontSize: 12.5,
              cursor: activeStep === 1 ? "default" : "pointer",
            }}
          >
            Previous Step
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {activeStep < 5 ? (
              <button
                type="button"
                onClick={() =>
                  setActiveStep((prev) =>
                    prev < 5 ? ((prev + 1) as WizardStepId) : prev
                  )
                }
                style={{
                  padding: "8px 18px",
                  borderRadius: 8,
                  border: "none",
                  background: "#007A53",
                  color: "#FFFFFF",
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                Next Step &rarr;
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: "8px 18px",
                  borderRadius: 8,
                  border: "none",
                  background: "#007A53",
                  color: "#FFFFFF",
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                Finish Setup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
