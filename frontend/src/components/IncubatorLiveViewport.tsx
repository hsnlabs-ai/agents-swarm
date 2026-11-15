import React, { useCallback, useEffect, useRef, useState } from "react";

interface TargetPreset {
  id: string;
  label: string;
  url: string;
  description: string;
}

interface LiveCursorState {
  x: number;
  y: number;
  visible: boolean;
  clicking: boolean;
  action: string;
  label: string;
}

interface LiveStep {
  step_index: number;
  action: string;
  target: string;
  status: string;
  detail: string;
  elapsed_ms: number;
}

interface LiveSessionState {
  session_id: string;
  scout_id: string;
  cep: string;
  preset_id: string;
  target_url: string;
  page_title: string;
  mode: string;
  control_owner: "idle" | "bot" | "human";
  bot_running: boolean;
  viewport_width: number;
  viewport_height: number;
  fps: number;
  latency_ms: number;
  cursor: LiveCursorState;
  steps: LiveStep[];
  last_frame_b64?: string;
  error?: string | null;
  blocked_reason?: string | null;
}

interface ComputerUseStatusResponse {
  enabled?: boolean;
  mode?: string;
  remote_cdp_url?: string;
  playground_only_guard?: boolean;
}

interface IncubatorLiveViewportProps {
  scoutId: string;
  cep: string;
  playgroundGuard: boolean;
}

const DEFAULT_PRESETS: TargetPreset[] = [
  {
    id: "sandbox",
    label: "Sandbox · Consultor de Compras (Local)",
    url: "/sandbox/webchat",
    description: "Superfície local com loja e chat de vendas pronto para testar CEP e compras.",
  },
  {
    id: "magalu",
    label: "Magalu · Televendas Chat",
    url: "https://atendimento.magazineluiza.com.br/hc/pt-br/p/contatos",
    description: "Portal de atendimento Magazine Luiza com widget de compra no chat.",
  },
  {
    id: "renner",
    label: "Lojas Renner · Atendimento",
    url: "https://www.lojasrenner.com.br/atendimento",
    description: "Canal web de atendimento Lojas Renner.",
  },
  {
    id: "boticario",
    label: "O Boticário · Atendimento",
    url: "https://www.boticario.com.br/atendimento",
    description: "Canal web de atendimento O Boticário.",
  },
  {
    id: "bridge",
    label: "WhatsApp Bridge (:3001)",
    url: "http://127.0.0.1:3001/",
    description: "Painel local de sessões WhatsApp Baileys / QR Code.",
  },
];

export const IncubatorLiveViewport: React.FC<IncubatorLiveViewportProps> = ({
  scoutId,
  cep,
  playgroundGuard,
}) => {
  const [presets, setPresets] = useState<TargetPreset[]>(DEFAULT_PRESETS);
  const [selectedPreset, setSelectedPreset] = useState<string>("sandbox");
  const [sessionState, setSessionState] = useState<LiveSessionState | null>(null);
  const [frameDataUrl, setFrameDataUrl] = useState<string | null>(null);
  const [cursor, setCursor] = useState<LiveCursorState>({
    x: 640,
    y: 400,
    visible: false,
    clicking: false,
    action: "",
    label: scoutId || "Bot",
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [runtimeMode, setRuntimeMode] = useState<"local_cdp" | "remote_cdp">("local_cdp");
  const [cdpUrlInput, setCdpUrlInput] = useState<string>("http://127.0.0.1:9222");
  const [showRuntimeConfig, setShowRuntimeConfig] = useState(false);
  const [switchingRuntime, setSwitchingRuntime] = useState(false);
  const [sessionReloadNonce, setSessionReloadNonce] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const lastMoveSentRef = useRef<number>(0);

  const cleanScout = (scoutId || "flora")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "") || "flora";
  const cleanCep = (cep || "01310-100").trim() || "01310-100";

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    if (!playgroundGuard) return;
    let cancelled = false;

    const initSession = async () => {
      setConnecting(true);
      setErrorMsg(null);
      try {
        const presetsRes = await fetch(
          `/api/incubator/computer-use/presets?cep=${encodeURIComponent(cleanCep)}&scout_id=${encodeURIComponent(cleanScout)}`
        );
        if (presetsRes.ok) {
          const pData = (await presetsRes.json()) as { presets?: TargetPreset[] };
          if (!cancelled && Array.isArray(pData.presets) && pData.presets.length > 0) {
            setPresets(pData.presets);
          }
        }

        const statusRes = await fetch("/api/incubator/computer-use/status");
        if (statusRes.ok) {
          const sData = (await statusRes.json()) as ComputerUseStatusResponse;
          if (!cancelled) {
            if (sData.mode === "remote_cdp") {
              setRuntimeMode("remote_cdp");
            } else if (sData.mode === "local_cdp" || sData.mode === "simulated") {
              setRuntimeMode("local_cdp");
            }
            if (sData.remote_cdp_url && sData.remote_cdp_url.trim()) {
              setCdpUrlInput(sData.remote_cdp_url.trim());
            }
          }
          if (sData.playground_only_guard && !sData.enabled) {
            await fetch("/api/incubator/computer-use/toggle", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ enabled: true }),
            });
          }
        }

        const startRes = await fetch("/api/incubator/computer-use/session/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scout_id: cleanScout,
            cep: cleanCep,
            preset_id: selectedPreset,
          }),
        });
        if (!startRes.ok) {
          const err = (await startRes.json().catch(() => ({}))) as { detail?: string };
          if (!cancelled) {
            setErrorMsg(err.detail || "Falha ao iniciar sessão de navegador ao vivo.");
            setConnecting(false);
          }
          return;
        }
        const started = (await startRes.json()) as LiveSessionState;
        if (cancelled) {
          void fetch(`/api/incubator/computer-use/session/${encodeURIComponent(started.session_id)}`, {
            method: "DELETE",
          });
          return;
        }

        sessionIdRef.current = started.session_id;
        setSessionState(started);
        setCursor(started.cursor);
        if (started.last_frame_b64 && started.last_frame_b64.length > 500) {
          setFrameDataUrl(`data:image/jpeg;base64,${started.last_frame_b64}`);
        }

        const connectSocket = (targetSid: string, retried = false) => {
          if (cancelled) return;
          const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
          const ws = new WebSocket(
            `${wsProto}//${window.location.host}/ws/incubator/computer-use/${encodeURIComponent(targetSid)}`
          );
          wsRef.current = ws;

          ws.onopen = () => {
            if (!cancelled) {
              setWsConnected(true);
              setConnecting(false);
              setErrorMsg(null);
            }
          };
          ws.onmessage = (evt) => {
            if (cancelled) return;
            try {
              const msg = JSON.parse(String(evt.data)) as {
                type?: string;
                data?: string;
                fps?: number;
                detail?: string;
                payload?: LiveSessionState | LiveCursorState;
              };
              if (msg.type === "frame" && msg.data && msg.data.length > 500) {
                setFrameDataUrl(`data:image/jpeg;base64,${msg.data}`);
                if (typeof msg.fps === "number") {
                  setSessionState((prev) => (prev ? { ...prev, fps: msg.fps ?? prev.fps } : prev));
                }
              } else if (msg.type === "cursor" && msg.payload) {
                setCursor(msg.payload as LiveCursorState);
              } else if (msg.type === "state" && msg.payload) {
                const nextState = msg.payload as LiveSessionState;
                setSessionState(nextState);
                if (nextState.cursor) setCursor(nextState.cursor);
                if (nextState.error) setErrorMsg(nextState.error);
              } else if (msg.type === "error" && msg.detail) {
                if (!retried && msg.detail.includes("not found")) {
                  ws.close();
                  void fetch("/api/incubator/computer-use/session/start", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      scout_id: cleanScout,
                      cep: cleanCep,
                      preset_id: selectedPreset,
                    }),
                  })
                    .then((r) => (r.ok ? (r.json() as Promise<LiveSessionState>) : null))
                    .then((restarted) => {
                      if (!cancelled && restarted) {
                        sessionIdRef.current = restarted.session_id;
                        setSessionState(restarted);
                        connectSocket(restarted.session_id, true);
                      }
                    });
                  return;
                }
                setErrorMsg(msg.detail);
              }
            } catch {
              // ignore malformed socket message
            }
          };
          ws.onclose = () => {
            if (!cancelled) setWsConnected(false);
          };
        };

        connectSocket(started.session_id);
      } catch {
        if (!cancelled) {
          setErrorMsg("Backend indisponível para streaming CDP.");
          setConnecting(false);
        }
      }
    };

    void initSession();

    return () => {
      cancelled = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [playgroundGuard, sessionReloadNonce]);

  const handleApplyRuntime = async (nextMode: "local_cdp" | "remote_cdp", customCdpUrl?: string) => {
    setSwitchingRuntime(true);
    setErrorMsg(null);
    const trimmedCdp = (customCdpUrl ?? cdpUrlInput).trim();
    if (nextMode === "remote_cdp" && !trimmedCdp) {
      setErrorMsg("Informe o endpoint CDP HTTP (ex.: http://127.0.0.1:9222) para conectar ao Browser Externo.");
      setSwitchingRuntime(false);
      return;
    }
    try {
      const res = await fetch("/api/incubator/computer-use/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          mode: nextMode,
          cdp_url: nextMode === "remote_cdp" ? trimmedCdp : "",
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setErrorMsg(err.detail || "Falha ao alternar o runtime CDP.");
        setSwitchingRuntime(false);
        return;
      }
      setRuntimeMode(nextMode);
      setFrameDataUrl(null);
      setWsConnected(false);
      if (nextMode === "local_cdp") {
        setShowRuntimeConfig(false);
      }
      setSessionReloadNonce((n) => n + 1);
    } catch {
      setErrorMsg("Erro de rede ao configurar o runtime CDP.");
    } finally {
      setSwitchingRuntime(false);
    }
  };

  useEffect(() => {
    if (!wsConnected || !sessionState) return;
    if (sessionState.cep === cleanCep) return;
    const timer = window.setTimeout(() => {
      sendWs({
        type: "navigate",
        preset_id: selectedPreset,
        cep: cleanCep,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [cleanCep, selectedPreset, sendWs, sessionState, wsConnected]);

  const handlePresetChange = (nextPreset: string) => {
    setSelectedPreset(nextPreset);
    setErrorMsg(null);
    setFrameDataUrl(null);
    sendWs({
      type: "navigate",
      preset_id: nextPreset,
      cep: cleanCep,
    });
  };

  const handleStartMission = () => {
    setErrorMsg(null);
    sendWs({ type: "start_mission", mission: "commerce_chat" });
  };

  const handleSetControl = (owner: "bot" | "human" | "idle") => {
    setErrorMsg(null);
    sendWs({ type: "set_control", owner });
    if (owner === "human") {
      viewportRef.current?.focus();
    }
  };

  const controlOwner = sessionState?.control_owner ?? "idle";
  const isHuman = controlOwner === "human";
  const isBot = controlOwner === "bot" || Boolean(sessionState?.bot_running);
  const vpWidth = sessionState?.viewport_width || 1280;
  const vpHeight = sessionState?.viewport_height || 800;

  const mapPointerCoords = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(vpWidth, ((e.clientX - rect.left) / rect.width) * vpWidth));
    const y = Math.max(0, Math.min(vpHeight, ((e.clientY - rect.top) / rect.height) * vpHeight));
    return { x, y };
  };

  const handleViewportMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isHuman) return;
    const now = Date.now();
    if (now - lastMoveSentRef.current < 45) return;
    lastMoveSentRef.current = now;
    const { x, y } = mapPointerCoords(e);
    sendWs({ type: "human_input", kind: "mouse", event: "move", x, y });
  };

  const handleViewportMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isHuman) return;
    e.currentTarget.focus();
    const { x, y } = mapPointerCoords(e);
    sendWs({ type: "human_input", kind: "mouse", event: "down", x, y });
  };

  const handleViewportMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isHuman) return;
    const { x, y } = mapPointerCoords(e);
    sendWs({ type: "human_input", kind: "mouse", event: "up", x, y });
  };

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isHuman) return;
    const { x, y } = mapPointerCoords(e);
    sendWs({ type: "human_input", kind: "mouse", event: "wheel", x, y, delta_y: e.deltaY });
  };

  const handleViewportKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isHuman) return;
    if (["Enter", "Backspace", "Tab", "Escape"].includes(e.key)) {
      e.preventDefault();
      sendWs({ type: "human_input", kind: "key", key: e.key });
      return;
    }
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      sendWs({ type: "human_input", kind: "key", text: e.key });
    }
  };

  const activePresetObj = presets.find((p) => p.id === selectedPreset) || presets[0];
  const displayUrl = sessionState?.target_url || activePresetObj?.url || "/sandbox/webchat";
  const showLocalSandboxFallback =
    !frameDataUrl && (selectedPreset === "sandbox" || sessionState?.mode === "simulated");
  const steps = sessionState?.steps || [];
  const blockedReason = sessionState?.blocked_reason || null;

  return (
    <section
      data-testid="incubator-live-viewport"
      style={{
        background: "var(--raised)",
        borderRadius: 18,
        boxShadow: "var(--shadow-card), inset 0 0 0 1px var(--line)",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "14px 22px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: "50%",
              background: blockedReason ? "#D97706" : isHuman ? "#F59E0B" : wsConnected ? "#10B981" : "#9CA3AF",
              display: "inline-block",
            }}
          />
          <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: "var(--ink)" }}>
            Browser ao Vivo · Computer Use
          </h2>
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              padding: "2px 9px",
              borderRadius: 999,
              background: "var(--bg)",
              border: "1px solid var(--line)",
              color: "var(--ink2)",
            }}
          >
            Playground · {sessionState?.mode || runtimeMode}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setShowRuntimeConfig((prev) => !prev)}
            style={{
              border: runtimeMode === "remote_cdp" ? "1px solid var(--accent)" : "1px solid var(--line-strong)",
              background: runtimeMode === "remote_cdp" ? "rgba(16, 185, 129, 0.08)" : "var(--bg)",
              color: "var(--ink)",
              fontSize: 12,
              fontWeight: 600,
              padding: "4px 10px",
              borderRadius: 999,
              cursor: "pointer",
            }}
          >
            {runtimeMode === "remote_cdp" ? "Browser Externo (CDP)" : "Chrome Local (Headless)"} · Configurar
          </button>
          <span style={{ fontSize: 12, color: "var(--ink3)" }}>
            Agente: <strong style={{ color: "var(--ink)" }}>{sessionState?.scout_id || cleanScout}</strong> · CEP{" "}
            <strong style={{ color: "var(--ink)" }}>{sessionState?.cep || cleanCep}</strong>
          </span>
        </div>
      </div>

      {showRuntimeConfig && (
        <div
          style={{
            padding: "10px 18px",
            background: "var(--bg)",
            borderBottom: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: 1 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink2)" }}>Runtime:</span>
            <button
              type="button"
              disabled={switchingRuntime}
              onClick={() => void handleApplyRuntime("local_cdp")}
              style={{
                border: runtimeMode === "local_cdp" ? "1px solid var(--accent)" : "1px solid var(--line-strong)",
                background: runtimeMode === "local_cdp" ? "var(--accent)" : "var(--raised)",
                color: runtimeMode === "local_cdp" ? "#FFFFFF" : "var(--ink)",
                fontSize: 12,
                fontWeight: 600,
                padding: "5px 10px",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              Chrome Local (Headless)
            </button>
            <button
              type="button"
              disabled={switchingRuntime}
              onClick={() => setRuntimeMode("remote_cdp")}
              style={{
                border: runtimeMode === "remote_cdp" ? "1px solid var(--accent)" : "1px solid var(--line-strong)",
                background: runtimeMode === "remote_cdp" ? "rgba(16, 185, 129, 0.12)" : "var(--raised)",
                color: "var(--ink)",
                fontSize: 12,
                fontWeight: 600,
                padding: "5px 10px",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              Browser Externo / Donut / Steel (CDP)
            </button>
            <input
              type="url"
              aria-label="Endpoint HTTP CDP externo"
              value={cdpUrlInput}
              onChange={(e) => setCdpUrlInput(e.target.value)}
              placeholder="http://127.0.0.1:9222"
              style={{
                flex: 1,
                minWidth: 210,
                maxWidth: 320,
                padding: "5px 10px",
                borderRadius: 8,
                border: "1px solid var(--line-strong)",
                background: "var(--raised)",
                color: "var(--ink)",
                fontSize: 12,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              }}
            />
            <button
              type="button"
              disabled={switchingRuntime}
              onClick={() => void handleApplyRuntime("remote_cdp", cdpUrlInput)}
              style={{
                border: "none",
                background: "var(--accent)",
                color: "#FFFFFF",
                fontSize: 12,
                fontWeight: 600,
                padding: "6px 12px",
                borderRadius: 8,
                cursor: switchingRuntime ? "wait" : "pointer",
              }}
            >
              {switchingRuntime ? "Conectando..." : "Conectar CDP"}
            </button>
          </div>
          <span style={{ fontSize: 11.5, color: "var(--ink3)" }}>
            Aponte para Donut Browser, Steel, Browserbase ou Chrome local visível com{" "}
            <code>--remote-debugging-port=9222</code>.
          </span>
        </div>
      )}

      {/* Browser Chrome Bar */}
      <div
        style={{
          padding: "10px 18px",
          background: "var(--bg)",
          borderBottom: "1px solid var(--line)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 240 }}>
          <select
            aria-label="Selecionar alvo do navegador"
            value={selectedPreset}
            onChange={(e) => handlePresetChange(e.target.value)}
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              padding: "7px 10px",
              borderRadius: 9,
              border: "1px solid var(--line-strong)",
              background: "var(--raised)",
              color: "var(--ink)",
              cursor: "pointer",
            }}
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <div
            style={{
              flex: 1,
              minWidth: 160,
              padding: "7px 11px",
              borderRadius: 9,
              border: "1px solid var(--line)",
              background: "var(--raised)",
              fontSize: 12,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              color: "var(--ink2)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            CDP · {displayUrl}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          {!isHuman ? (
            <button
              type="button"
              onClick={() => handleSetControl("human")}
              style={{
                border: isBot ? "1px solid #F59E0B" : "1px solid var(--line-strong)",
                background: isBot ? "rgba(245, 158, 11, 0.12)" : "var(--raised)",
                color: "var(--ink)",
                fontSize: 12.5,
                fontWeight: 600,
                padding: "7px 13px",
                borderRadius: 9,
                cursor: "pointer",
              }}
            >
              {isBot ? "Assumir Controle (Pausar Bot)" : "Controle Manual"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSetControl("bot")}
              style={{
                border: "none",
                background: "var(--accent)",
                color: "#FFFFFF",
                fontSize: 12.5,
                fontWeight: 600,
                padding: "7px 13px",
                borderRadius: 9,
                cursor: "pointer",
              }}
            >
              Devolver ao Bot →
            </button>
          )}

          {!isBot && !isHuman && (
            <button
              type="button"
              disabled={Boolean(blockedReason)}
              onClick={handleStartMission}
              style={{
                border: "none",
                background: blockedReason ? "#9CA3AF" : "var(--accent)",
                color: "#FFFFFF",
                fontSize: 12.5,
                fontWeight: 600,
                padding: "7px 14px",
                borderRadius: 9,
                cursor: blockedReason ? "not-allowed" : "pointer",
              }}
            >
              {blockedReason ? "Bot Pausado (WAF)" : "Iniciar Bot no Chat →"}
            </button>
          )}
        </div>
      </div>

      {blockedReason && (
        <div
          data-testid="incubator-waf-blocked-banner"
          style={{
            padding: "10px 18px",
            background: "rgba(245, 158, 11, 0.12)",
            borderBottom: "1px solid rgba(217, 119, 6, 0.35)",
            color: "#92400E",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div>
            <strong>Proteção anti-bot detectada ({blockedReason}):</strong> o bot foi interrompido com
            segurança e não tenta burlar CAPTCHA/WAF. Clique em <strong>Assumir Controle</strong> para
            concluir aqui dentro da Incubadora (o cookie fica salvo no perfil do agente) ou conecte{" "}
            <strong>Steel (Apache-2.0) / CDP externo</strong>.
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {!isHuman && (
              <button
                type="button"
                onClick={() => handleSetControl("human")}
                style={{
                  border: "1px solid #D97706",
                  background: "#FEF3C7",
                  color: "#92400E",
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "5px 10px",
                  borderRadius: 8,
                  cursor: "pointer",
                }}
              >
                Assumir Controle aqui
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRuntimeConfig(true)}
              style={{
                border: "1px solid rgba(146, 64, 14, 0.35)",
                background: "#FFFFFF",
                color: "#92400E",
                fontSize: 12,
                fontWeight: 600,
                padding: "5px 10px",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              Configurar CDP
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          style={{
            padding: "8px 18px",
            background: "rgba(239, 68, 68, 0.08)",
            borderBottom: "1px solid var(--line)",
            color: "#B91C1C",
            fontSize: 12.5,
            fontWeight: 500,
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Main Split: Large Browser Viewport + Live CDP Action Rail */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 290px",
        }}
      >
        {/* Left: Live Viewport */}
        <div
          ref={viewportRef}
          tabIndex={isHuman ? 0 : -1}
          onMouseMove={handleViewportMouseMove}
          onMouseDown={handleViewportMouseDown}
          onMouseUp={handleViewportMouseUp}
          onWheel={handleViewportWheel}
          onKeyDown={handleViewportKeyDown}
          style={{
            position: "relative",
            height: 470,
            background: "#F5F6F8",
            borderRight: "1px solid var(--line)",
            overflow: "hidden",
            outline: isHuman ? "2px solid #F59E0B" : "none",
            outlineOffset: -2,
            cursor: isHuman ? "crosshair" : "default",
            userSelect: "none",
          }}
        >
          {frameDataUrl ? (
            <img
              src={frameDataUrl}
              alt="Stream ao vivo do navegador CDP"
              draggable={false}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                display: "block",
                background: "#F5F6F8",
              }}
            />
          ) : showLocalSandboxFallback ? (
            <iframe
              title="Superfície Sandbox Webchat"
              src={`/sandbox/webchat?cep=${encodeURIComponent(cleanCep)}&agent=${encodeURIComponent(cleanScout)}`}
              style={{
                width: "100%",
                height: "100%",
                border: "none",
                display: "block",
                pointerEvents: isHuman ? "auto" : "none",
              }}
            />
          ) : (
            <div
              style={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: 24,
                textAlign: "center",
                gap: 8,
                color: "#374151",
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700 }}>
                {connecting ? "Conectando sessão Chrome CDP..." : `Aguardando stream de ${activePresetObj?.label}`}
              </div>
              <div style={{ fontSize: 12.5, color: "#6B7280", maxWidth: 420 }}>
                {activePresetObj?.description}
              </div>
            </div>
          )}

          {/* Linked-Helper-style Bot Cursor Overlay */}
          {cursor.visible && !isHuman && (
            <div
              style={{
                position: "absolute",
                left: `${(cursor.x / vpWidth) * 100}%`,
                top: `${(cursor.y / vpHeight) * 100}%`,
                pointerEvents: "none",
                zIndex: 20,
                transition: "left 110ms linear, top 110ms linear",
                transform: "translate(-3px, -3px)",
              }}
            >
              {cursor.clicking && (
                <span
                  style={{
                    position: "absolute",
                    left: -10,
                    top: -10,
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    border: "2px solid #10B981",
                    background: "rgba(16, 185, 129, 0.18)",
                  }}
                />
              )}
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 3l7.2 17 2.6-6.2L20 11.2 4 3z"
                  fill="#10B981"
                  stroke="#064E3B"
                  strokeWidth="1.5"
                />
              </svg>
              <span
                style={{
                  marginLeft: 12,
                  marginTop: -2,
                  display: "inline-block",
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: "#059669",
                  color: "#FFFFFF",
                  fontSize: 12,
                  fontWeight: 700,
                  boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
                }}
              >
                {cursor.label || cleanScout}
              </span>
            </div>
          )}

          {/* Bottom Status Pill inside Viewport */}
          <div
            style={{
              position: "absolute",
              left: 14,
              bottom: 14,
              zIndex: 25,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 12px",
              borderRadius: 10,
              background: "rgba(255, 255, 255, 0.94)",
              border: "1px solid #E5E7EB",
              boxShadow: "0 4px 12px rgba(15, 23, 42, 0.1)",
              fontSize: 12,
              fontWeight: 600,
              color: "#111827",
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: isHuman ? "#F59E0B" : isBot ? "#10B981" : "#3B82F6",
              }}
            />
            <span>
              {isHuman
                ? "Controle humano ativo · Clique ou digite na tela"
                : isBot
                  ? `Bot pilotando: ${cursor.action || "executando ações CDP"}`
                  : "Superfície aberta · Pronta para o bot ou controle manual"}
            </span>
          </div>
        </div>

        {/* Right: Live CDP Telemetry Rail */}
        <div
          style={{
            height: 470,
            padding: 14,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 12,
            background: "var(--raised)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 10, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
                Ações CDP ao vivo
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "2px 8px",
                  borderRadius: 6,
                  background: isHuman ? "rgba(245, 158, 11, 0.16)" : "var(--bg)",
                  color: isHuman ? "#B45309" : "var(--ink2)",
                }}
              >
                {isHuman ? "Humano" : isBot ? "Bot Ativo" : "Pronto"}
              </span>
            </div>

            <div style={{ fontSize: 12, color: "var(--ink3)" }}>
              {sessionState?.fps ? `${sessionState.fps} fps` : "Stream pronto"} ·{" "}
              {sessionState?.latency_ms ? `${sessionState.latency_ms} ms` : "CDP"}
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                overflowY: "auto",
                maxHeight: 310,
              }}
            >
              {steps.length === 0 ? (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: 9,
                    border: "1px solid var(--line)",
                    background: "var(--bg)",
                    fontSize: 12,
                    color: "var(--ink2)",
                  }}
                >
                  Superfície pronta. Clique em <strong>Iniciar Bot no Chat</strong> para ver cursor, cliques e digitação ao vivo.
                </div>
              ) : (
                steps.map((st, idx) => {
                  const isLast = idx === steps.length - 1;
                  return (
                    <div
                      key={`${st.step_index}-${st.action}-${idx}`}
                      style={{
                        padding: "8px 10px",
                        borderRadius: 9,
                        border: isLast ? "1px solid var(--accent)" : "1px solid var(--line)",
                        background: isLast ? "var(--bg)" : "transparent",
                        fontSize: 12,
                        color: isLast ? "var(--ink)" : "var(--ink2)",
                        lineHeight: 1.35,
                      }}
                    >
                      <div style={{ fontWeight: isLast ? 600 : 500 }}>
                        {st.step_index}. {st.detail}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid var(--line)",
              background: "var(--bg)",
              fontSize: 12,
              color: "var(--ink2)",
              lineHeight: 1.4,
            }}
          >
            <strong style={{ color: "var(--ink)" }}>Trava segura:</strong> ao clicar em{" "}
            <em>Assumir Controle</em>, o bot pausa automaticamente para evitar cliques simultâneos.
          </div>
        </div>
      </div>
    </section>
  );
};
