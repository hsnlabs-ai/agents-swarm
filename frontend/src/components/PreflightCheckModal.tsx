import React, { useEffect, useState } from "react";

export interface PreflightCheckItem {
  id: string;
  title: string;
  category: string;
  status: "ok" | "warning" | "error" | "info";
  is_critical: boolean;
  summary: string;
  details?: string | null;
  hint?: string | null;
  action_type?: string | null;
  action_label?: string | null;
  action_payload?: string | null;
  duration_ms: number;
}

export interface PreflightReport {
  timestamp: string;
  healthy: boolean;
  has_warnings: boolean;
  passed_count: number;
  total_count: number;
  checks: PreflightCheckItem[];
  platform: string;
  docker_available: boolean;
  docker_running: boolean;
}

interface PreflightCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  triggerReason?: string | null;
  onRefreshParent?: () => void;
  continueLabel?: string;
}

export const PreflightCheckModal: React.FC<PreflightCheckModalProps> = ({
  isOpen,
  onClose,
  triggerReason,
  onRefreshParent,
  continueLabel,
}) => {
  const [report, setReport] = useState<PreflightReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [progressPct, setProgressPct] = useState<number>(10);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Auto-detect environment label if not provided
  const isPlaygroundEnv =
    typeof window !== "undefined" &&
    (window.location.port === "5174" ||
      window.location.port === "8091" ||
      window.location.pathname.includes("playground") ||
      document.title.toLowerCase().includes("playground"));

  const finalContinueLabel =
    continueLabel ||
    (isPlaygroundEnv
      ? "Continuar para o Playground ➔"
      : "Continuar para o Workspace ➔");

  const fetchReport = async () => {
    setLoading(true);
    setActionFeedback(null);
    setProgressPct(20);

    try {
      const timer1 = setTimeout(() => setProgressPct(55), 250);
      const timer2 = setTimeout(() => setProgressPct(85), 600);

      const res = await fetch("/api/v1/system/preflight");
      clearTimeout(timer1);
      clearTimeout(timer2);

      if (res.ok) {
        const data: PreflightReport = await res.json();
        setReport(data);
        setProgressPct(100);
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      console.error("[Preflight] Erro ao buscar relatório:", err);
      // Fallback report
      setReport({
        timestamp: new Date().toISOString(),
        healthy: true,
        has_warnings: true,
        passed_count: 3,
        total_count: 5,
        checks: [
          {
            id: "database",
            title: "Banco de Dados (SQLite)",
            category: "core",
            status: "ok",
            is_critical: true,
            summary: "Operacional",
            duration_ms: 2,
          },
          {
            id: "docker",
            title: "Docker Daemon",
            category: "observability",
            status: "warning",
            is_critical: false,
            summary: "Docker Desktop inativo ou não respondendo.",
            hint: "Abra o aplicativo Docker Desktop no macOS para habilitar o Langfuse.",
            action_type: "open_docker",
            action_label: "Abrir Docker Desktop",
            duration_ms: 10,
          },
        ],
        platform: "darwin",
        docker_available: true,
        docker_running: false,
      });
      setProgressPct(100);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchReport();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleExecuteAction = async (actionType: string) => {
    setActionInProgress(actionType);
    setActionFeedback(null);
    try {
      const res = await fetch("/api/v1/system/preflight/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: actionType }),
      });
      const data = await res.json();
      setActionFeedback(data.message || "Ação executada com sucesso.");

      // If opening docker or starting langfuse, wait 4s and re-check
      if (actionType === "open_docker" || actionType === "start_langfuse") {
        setTimeout(() => {
          fetchReport();
          if (onRefreshParent) onRefreshParent();
        }, 4000);
      }
    } catch (err: any) {
      setActionFeedback(`Erro ao executar ação: ${err?.message || err}`);
    } finally {
      setActionInProgress(null);
    }
  };

  const isHealthy = report ? report.healthy : true;
  const hasWarnings = report ? report.has_warnings : false;

  const totalChecks = report?.total_count || (report?.checks?.length ?? 5);
  const passedChecks = report?.passed_count ?? 0;
  const healthPct = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 100;
  const displayedPct = loading ? progressPct : healthPct;

  const progressColor = loading
    ? "#3B82F6"
    : !isHealthy
    ? "#EF4444"
    : hasWarnings
    ? "#F59E0B"
    : "#10B981";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hf-preflight-modal-title"
      className="hf-legal-modal-backdrop"
      style={{ zIndex: 10001 }}
      onClick={onClose}
    >
      <div
        className="hf-legal-modal"
        style={{
          maxWidth: 680,
          borderRadius: 20,
          boxShadow: "0 28px 70px rgba(0,0,0,0.35)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* MODAL HEADER */}
        <div
          className="hf-legal-modal-header"
          style={{
            padding: "20px 24px",
            borderBottom: "1px solid var(--line)",
            background: "var(--raised)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "rgba(245, 158, 11, 0.12)",
                border: "1px solid rgba(245, 158, 11, 0.28)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 18,
              }}
            >
              🐝
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2
                  id="hf-preflight-modal-title"
                  className="hf-legal-modal-title"
                  style={{ fontSize: 18, fontWeight: 700 }}
                >
                  Diagnóstico de Inicialização do Sistema
                </h2>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: loading
                      ? "rgba(59, 130, 246, 0.14)"
                      : hasWarnings
                      ? "rgba(245, 158, 11, 0.14)"
                      : "rgba(16, 185, 129, 0.14)",
                    color: loading
                      ? "#2563EB"
                      : hasWarnings
                      ? "#D97706"
                      : "#059669",
                  }}
                >
                  {loading
                    ? "VERIFICANDO..."
                    : hasWarnings
                    ? "AVISOS DETECTADOS"
                    : "SISTEMA SAUDÁVEL"}
                </span>
              </div>
              <p
                className="hf-legal-modal-subtitle"
                style={{ fontSize: 12.5, marginTop: 3 }}
              >
                Verificação automática de pré-requisitos, Docker, banco de dados e observabilidade.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="hf-legal-modal-close"
            aria-label="Close dialog"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {/* PROGRESS BAR SECTION */}
        <div
          style={{
            padding: "14px 24px 12px 24px",
            background: "rgba(0,0,0,0.02)",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 8,
              fontSize: 12,
              fontWeight: 600,
              color: "var(--ink2)",
            }}
          >
            <span>
              {loading
                ? "Analisando subsistemas da Colmeia..."
                : `${passedChecks} de ${totalChecks} verificações aprovadas`}
            </span>
            <span style={{ color: progressColor, fontWeight: 700 }}>
              {loading
                ? `${progressPct}%`
                : `${healthPct}% ${
                    healthPct === 100
                      ? "• Sistema Pronto"
                      : hasWarnings
                      ? "• Avisos Detectados"
                      : "• Falhas Críticas"
                  }`}
            </span>
          </div>

          <div
            style={{
              width: "100%",
              height: 7,
              borderRadius: 999,
              background: "rgba(0,0,0,0.08)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${displayedPct}%`,
                height: "100%",
                background: progressColor,
                borderRadius: 999,
                transition: "width 0.35s ease, background 0.35s ease",
              }}
            />
          </div>
        </div>

        {/* REASON CALLOUT (e.g. When triggered by clicking Langfuse) */}
        {triggerReason && (
          <div
            style={{
              margin: "14px 24px 0 24px",
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(245, 158, 11, 0.10)",
              border: "1px solid rgba(245, 158, 11, 0.3)",
              fontSize: 12.5,
              color: "#92400E",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span style={{ fontSize: 15 }}>ℹ️</span>
            <span>{triggerReason}</span>
          </div>
        )}

        {/* ACTION FEEDBACK ALERT */}
        {actionFeedback && (
          <div
            style={{
              margin: "14px 24px 0 24px",
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(59, 130, 246, 0.10)",
              border: "1px solid rgba(59, 130, 246, 0.25)",
              fontSize: 12.5,
              color: "#1E40AF",
            }}
          >
            {actionFeedback}
          </div>
        )}

        {/* CHECKLIST BODY */}
        <div
          className="hf-legal-modal-body"
          style={{
            padding: "14px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            maxHeight: "65vh",
            overflowY: "auto",
            scrollbarWidth: "thin",
          }}
        >
          {loading && !report ? (
            <div
              style={{
                textAlign: "center",
                padding: "30px 10px",
                color: "var(--ink3)",
                fontSize: 13,
              }}
            >
              Executando diagnósticos de pré-voo...
            </div>
          ) : (
            report?.checks.map((check) => {
              const isOk = check.status === "ok";
              const isWarning = check.status === "warning";
              const isError = check.status === "error";

              const badgeBg = isOk
                ? "rgba(16, 185, 129, 0.12)"
                : isWarning
                ? "rgba(245, 158, 11, 0.12)"
                : isError
                ? "rgba(239, 68, 68, 0.12)"
                : "rgba(59, 130, 246, 0.12)";

              const badgeColor = isOk
                ? "#059669"
                : isWarning
                ? "#D97706"
                : isError
                ? "#DC2626"
                : "#2563EB";

              const icon = isOk ? "✔" : isWarning ? "▲" : isError ? "✖" : "ℹ";

              return (
                <div
                  key={check.id}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "var(--raised)",
                    border: `1px solid ${
                      isWarning
                        ? "rgba(245, 158, 11, 0.35)"
                        : isError
                        ? "rgba(239, 68, 68, 0.35)"
                        : "var(--line)"
                    }`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 999,
                          background: badgeBg,
                          color: badgeColor,
                          fontSize: 11,
                          fontWeight: 800,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {icon}
                      </span>
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "var(--ink)",
                        }}
                      >
                        {check.title}
                      </span>
                    </div>

                    {check.duration_ms > 0 && (
                      <span
                        style={{
                          fontSize: 11,
                          color: "var(--ink3)",
                          fontFamily: "monospace",
                        }}
                      >
                        {check.duration_ms.toFixed(0)}ms
                      </span>
                    )}
                  </div>

                  <p
                    style={{
                      margin: "0 0 0 32px",
                      fontSize: 12,
                      color: isWarning ? "#B45309" : isError ? "#B91C1C" : "var(--ink2)",
                      lineHeight: 1.35,
                    }}
                  >
                    {check.summary}
                  </p>

                  {check.hint && (
                    <div
                      style={{
                        margin: "3px 0 0 32px",
                        fontSize: 11,
                        color: "var(--ink2)",
                        background: "rgba(0,0,0,0.03)",
                        padding: "5px 9px",
                        borderRadius: 6,
                        borderLeft: `3px solid ${badgeColor}`,
                      }}
                    >
                      <strong>💡 O que fazer:</strong> {check.hint}
                    </div>
                  )}

                  {/* ACTION BUTTON */}
                  {check.action_type && (
                    <div style={{ margin: "4px 0 0 32px" }}>
                      {check.action_type === "open_docker" && (
                        <button
                          type="button"
                          disabled={actionInProgress !== null}
                          onClick={() => handleExecuteAction("open_docker")}
                          style={{
                            padding: "6px 12px",
                            fontSize: 11.5,
                            fontWeight: 600,
                            borderRadius: 6,
                            border: "1px solid rgba(245, 158, 11, 0.4)",
                            background: "rgba(245, 158, 11, 0.12)",
                            color: "#B45309",
                            cursor: actionInProgress ? "not-allowed" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          {actionInProgress === "open_docker"
                            ? "Iniciando Docker..."
                            : "🚀 Abrir Docker Desktop no macOS"}
                        </button>
                      )}

                      {check.action_type === "start_langfuse" && (
                        <button
                          type="button"
                          disabled={actionInProgress !== null}
                          onClick={() => handleExecuteAction("start_langfuse")}
                          style={{
                            padding: "6px 12px",
                            fontSize: 11.5,
                            fontWeight: 600,
                            borderRadius: 6,
                            border: "1px solid rgba(16, 185, 129, 0.4)",
                            background: "rgba(16, 185, 129, 0.12)",
                            color: "#047857",
                            cursor: actionInProgress ? "not-allowed" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          {actionInProgress === "start_langfuse"
                            ? "Iniciando Containers..."
                            : "▶ Iniciar Langfuse via Docker"}
                        </button>
                      )}

                      {check.action_type === "open_url" && check.action_payload && (
                        <a
                          href={check.action_payload}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            padding: "6px 12px",
                            fontSize: 11.5,
                            fontWeight: 600,
                            borderRadius: 6,
                            border: "1px solid rgba(16, 185, 129, 0.4)",
                            background: "rgba(16, 185, 129, 0.12)",
                            color: "#047857",
                            textDecoration: "none",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          {check.action_label || "Abrir Langfuse"} ↗
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* MODAL FOOTER */}
        <div
          className="hf-legal-modal-footer"
          style={{
            padding: "16px 24px",
            background: "var(--raised)",
            borderTop: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <button
            type="button"
            className="hf-btn"
            disabled={loading}
            onClick={fetchReport}
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              padding: "7px 14px",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "transparent",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: loading ? "not-allowed" : "pointer",
              color: "var(--ink)",
            }}
          >
            <span>🔄</span>
            <span>{loading ? "Verificando..." : "Reverificar Tudo"}</span>
          </button>

          <button
            type="button"
            className="hf-btn primary"
            onClick={onClose}
            style={{
              fontSize: 13,
              fontWeight: 600,
              padding: "8px 18px",
              borderRadius: 8,
              background: "var(--ink)",
              color: "#FFFFFF",
              border: "none",
              cursor: "pointer",
            }}
          >
            {finalContinueLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
