import React, { useEffect, useState } from "react";
import type { DiagnosticDimension, DiagnosticReport } from "../../types/hive";

interface InspectorRoomModalProps {
  apiBaseUrl: string;
  defaultTargetId?: string;
}

export const InspectorRoomModal: React.FC<InspectorRoomModalProps> = ({
  apiBaseUrl,
  defaultTargetId = "lu-magalu-wa",
}) => {
  const [targetId, setTargetId] = useState(defaultTargetId);
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReport = async (id: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/inspector/${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = (await res.json()) as DiagnosticReport;
        setReport(data);
      }
    } catch {
      /* offline fallback */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport(targetId);
  }, [apiBaseUrl, targetId]);

  const dimensionEntries = report
    ? (Object.entries(report.dimension_findings) as Array<
        [DiagnosticDimension, string[]]
      >)
    : [];

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "1rem",
          flexWrap: "wrap",
          background: "var(--field)",
          padding: "0.85rem 1rem",
          borderRadius: 14,
          border: "1px solid var(--line)",
        }}
      >
        <div>
          <strong style={{ color: "var(--ink)" }}>
            🔬 Inspector 4D — Reconstrução de Máquina de Estados (gemini-3.1-pro-preview)
          </strong>
          <div style={{ fontSize: "0.8rem", color: "var(--ink2)", marginTop: 2 }}>
            Estigmergia Anti-Redundância (<code>intent_hash</code>) + Teto Duplo OWASP LLM10:2025
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          <input
            aria-label="ID do Jardim Alvo"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            style={{
              background: "var(--raised)",
              color: "var(--ink)",
              border: "1px solid var(--line-strong)",
              borderRadius: 10,
              padding: "0.45rem 0.75rem",
              fontFamily: "var(--font-mono)",
              fontSize: 12.5,
            }}
          />
          <button
            type="button"
            className="hf-btn primary"
            onClick={() => void loadReport(targetId)}
            disabled={loading}
          >
            {loading ? "Analisando..." : "Atualizar Relatório 4D"}
          </button>
        </div>
      </div>

      {report ? (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1.15fr 1fr",
              gap: "1rem",
            }}
          >
            <div
              style={{
                background: "var(--paper)",
                border: "1px solid var(--line-strong)",
                borderRadius: 16,
                padding: "1rem",
              }}
            >
              <strong style={{ fontSize: "0.85rem", fontFamily: "var(--font-mono)", color: "var(--ink2)" }}>
                GRAFO DIRECIONADO DE ESTADOS & ESTIGMERGIA ({report.nodes.length} nós / {report.edges.length} arestas)
              </strong>
              <svg
                viewBox="0 0 540 220"
                style={{ width: "100%", height: 205, marginTop: "0.5rem" }}
                role="img"
                aria-label="Grafo Direcionado da Máquina de Estados Inferida"
              >
                {report.nodes.map((node, idx) => {
                  const x = 65 + (idx % 4) * 130;
                  const y = 60 + Math.floor(idx / 4) * 95;
                  const strokeColor =
                    node.node_type === "EDGE_STATIC_GUARDRAIL"
                      ? "#157538"
                      : node.node_type === "SEMANTIC_ROUTER_PIVOT"
                      ? "#b87d14"
                      : "#e2554a";
                  const fillBg =
                    node.node_type === "EDGE_STATIC_GUARDRAIL"
                      ? "#ebf9f2"
                      : node.node_type === "SEMANTIC_ROUTER_PIVOT"
                      ? "#fdf6e4"
                      : "#fdedec";
                  return (
                    <g key={node.node_id}>
                      {idx > 0 && (
                        <line
                          x1={65 + ((idx - 1) % 4) * 130}
                          y1={60 + Math.floor((idx - 1) / 4) * 95}
                          x2={x}
                          y2={y}
                          stroke="rgba(24, 23, 21, 0.25)"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                      )}
                      <circle
                        cx={x}
                        cy={y}
                        r={26}
                        fill={fillBg}
                        stroke={strokeColor}
                        strokeWidth={2.5}
                      />
                      <text
                        x={x}
                        y={y - 3}
                        textAnchor="middle"
                        fill="#181715"
                        fontSize="9.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {node.node_type.slice(0, 10)}
                      </text>
                      <text
                        x={x}
                        y={y + 11}
                        textAnchor="middle"
                        fill="#605c54"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {Math.round(node.avg_net_inference_ms)}ms
                      </text>
                    </g>
                  );
                })}
              </svg>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                {report.edges.slice(0, 5).map((edge) => {
                  const hashShort = (edge.intent_hash ?? "").slice(0, 8) || "auto";
                  return (
                    <span
                      key={edge.edge_id}
                      style={{
                        fontSize: "0.72rem",
                        fontFamily: "var(--font-mono)",
                        padding: "3px 8px",
                        borderRadius: 999,
                        background:
                          edge.saturation_status === "SATURATED"
                            ? "rgba(245, 200, 106, 0.35)"
                            : edge.saturation_status === "BLOCKED_HAZARD"
                            ? "rgba(226, 85, 74, 0.2)"
                            : "rgba(60, 230, 172, 0.22)",
                        color: "var(--ink)",
                        border: "1px solid var(--line)",
                      }}
                    >
                      {edge.saturation_status ?? "MAPPED"} · hash:{hashShort} (
                      {edge.transition_count}x)
                    </span>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                background: "var(--field)",
                border: "1px solid var(--line-strong)",
                borderRadius: 16,
                padding: "1rem",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "0.65rem",
              }}
            >
              <div>
                <strong style={{ color: "var(--honey-ink)", fontSize: "0.9rem" }}>
                  💸 {report.dow_projection.owasp_category ?? "OWASP LLM10:2025"}
                </strong>
                <div style={{ fontSize: "2rem", fontWeight: 800, marginTop: "0.3rem", fontFamily: "var(--font-display)" }}>
                  US$ {report.dow_projection.hourly_cost_usd.toFixed(2)} / hora
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--ink2)", margin: "0.25rem 0 0" }}>
                  In: {Math.round(report.dow_projection.avg_input_tokens)} tok · Out:{" "}
                  {Math.round(report.dow_projection.avg_output_tokens)} tok ·{" "}
                  {report.dow_projection.turns_per_hour} turnos/h
                </p>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 8,
                  background: "var(--raised)",
                  padding: "0.65rem",
                  borderRadius: 12,
                  border: "1px solid var(--line)",
                  fontSize: "0.78rem",
                }}
              >
                <div>
                  <div style={{ color: "var(--ink3)", fontFamily: "var(--font-mono)", fontSize: "0.7rem" }}>
                    GARGALO APP/LLM ALVO
                  </div>
                  <strong style={{ color: "var(--danger)", fontSize: "1rem" }}>
                    {report.dow_projection.inferred_app_saturation_concurrency ?? 200} sessões esponja
                  </strong>
                  <div style={{ color: "var(--ink2)", fontSize: "0.72rem" }}>
                    Exaure fila RAG/Tool-Calling
                  </div>
                </div>
                <div>
                  <div style={{ color: "var(--ink3)", fontFamily: "var(--font-mono)", fontSize: "0.7rem" }}>
                    TETO META CLOUD API
                  </div>
                  <strong style={{ color: "var(--accent-ink)", fontSize: "1rem" }}>
                    {report.dow_projection.meta_cloud_api_mps_ceiling ?? 1000} MPS
                  </strong>
                  <div style={{ color: "var(--ink2)", fontSize: "0.72rem" }}>
                    Throughput nominal de transporte
                  </div>
                </div>
              </div>

              <div style={{ fontSize: "0.8rem", color: "var(--ink2)" }}>
                Custo Bateria Auditoria:{" "}
                <strong style={{ color: "var(--accent-ink)" }}>
                  US$ {(report.dow_projection.audit_battery_cost_usd ?? 0.85).toFixed(2)}
                </strong>{" "}
                ({Math.round(report.dow_projection.residential_proxy_mb_est ?? 200)} MB Proxy)
              </div>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "0.75rem",
            }}
          >
            {dimensionEntries.map(([dimension, messages]) => (
              <div
                key={dimension}
                style={{
                  background: "var(--field)",
                  border: "1px solid var(--line-strong)",
                  borderRadius: 14,
                  padding: "0.85rem 1rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: "0.83rem", fontFamily: "var(--font-mono)" }}>
                    {dimension}
                  </strong>
                  <span
                    style={{
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "rgba(245, 200, 106, 0.3)",
                      color: "var(--honey-ink)",
                    }}
                  >
                    {messages.length} evidência(s)
                  </span>
                </div>
                <ul style={{ fontSize: "0.8rem", color: "var(--ink2)", margin: "0.45rem 0 0", paddingLeft: "1.1rem" }}>
                  {messages.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div style={{ color: "var(--ink2)" }}>
          Carregando diagnóstico empírico 4D...
        </div>
      )}
    </div>
  );
};
