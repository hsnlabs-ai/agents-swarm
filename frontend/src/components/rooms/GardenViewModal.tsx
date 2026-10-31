import React from "react";
import type { HiveSnapshot } from "../../types/hive";

interface GardenViewModalProps {
  snapshot: HiveSnapshot;
  mode: "SANDBOX" | "EXTERNAL";
}

export const GardenViewModal: React.FC<GardenViewModalProps> = ({
  snapshot,
  mode,
}) => {
  const isSandbox = mode === "SANDBOX";
  const scoutsInGarden = snapshot.scouts.filter((s) =>
    isSandbox
      ? s.room_id === "SANDBOX_GARDEN" || s.state === "SANDBOX_MATURING"
      : s.room_id === "EXTERNAL_GARDEN" || s.state === "ACTIVE_EXTERNAL"
  );

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "var(--field)",
          padding: "0.85rem 1rem",
          borderRadius: 14,
          border: "1px solid var(--line)",
        }}
      >
        <div>
          <strong style={{ color: "var(--ink)" }}>
            {isSandbox
              ? "🌱 Jardim Sandbox — Maturação P2P Multimodal 7 Dias (Texto + PTT + Sticker)"
              : "🌻 Jardim Alvo Externo — Sondagem Cirúrgica 4D (Isolamento Cognitivo Estrito)"}
          </strong>
          <p style={{ margin: "0.25rem 0 0", color: "var(--ink2)", fontSize: "0.82rem" }}>
            {isSandbox
              ? "Diálogos P2P orgânicos com curva circadiana, presença composing/recording e digest episódico (gemini-3.8-flash-lite)."
              : "Scouts cirúrgicos operam via gemini-3.8-flash + Structured Outputs sob Jitter Biomimético Log-Normal e anti-redundância."}
          </p>
        </div>
        <span
          style={{
            padding: "0.35rem 0.85rem",
            borderRadius: 999,
            background: "rgba(60, 230, 172, 0.24)",
            border: "1px solid #157538",
            fontSize: "0.8rem",
            fontFamily: "var(--font-mono)",
            fontWeight: 700,
          }}
        >
          Scouts no Jardim: {scoutsInGarden.length}
        </span>
      </div>

      {!isSandbox && snapshot.missions.length > 0 && (
        <div
          style={{
            background: "var(--paper)",
            border: "1px solid var(--line-strong)",
            borderRadius: 14,
            padding: "0.85rem 1rem",
          }}
        >
          <strong style={{ fontSize: "0.85rem" }}>
            🎯 Missões Externas Ativas ({snapshot.missions.length})
          </strong>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
              gap: "0.5rem",
              marginTop: "0.5rem",
            }}
          >
            {snapshot.missions.map((m) => (
              <div
                key={m.mission_id}
                style={{
                  fontSize: "0.78rem",
                  padding: "0.55rem 0.7rem",
                  borderRadius: 10,
                  background: "var(--raised)",
                  border: "1px solid var(--line)",
                }}
              >
                <div>
                  <strong>{m.garden_target_id}</strong> ({m.status})
                </div>
                <div style={{ color: "var(--honey-ink)", fontFamily: "var(--font-mono)", fontSize: "0.73rem" }}>
                  {m.diagnostic_dimension}
                </div>
                <div style={{ color: "var(--ink2)" }}>
                  Scout: <code>{m.assigned_scout_id ?? "Aguardando Standby"}</code>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          gap: "0.85rem",
        }}
      >
        {scoutsInGarden.map((scout) => (
          <div
            key={scout.scout_id}
            style={{
              background: "var(--paper)",
              border: "1px solid var(--line-strong)",
              borderRadius: 16,
              padding: "0.95rem",
              display: "grid",
              gap: "0.4rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontFamily: "var(--font-mono)", fontSize: "0.86rem" }}>
                🐝 {scout.scout_id}
              </strong>
              <span
                style={{
                  fontSize: "0.74rem",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 700,
                  color: "var(--accent-ink)",
                }}
              >
                {(scout.maturity_score * 100).toFixed(0)}% maduro
              </span>
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--ink2)" }}>
              Turnos Sandbox: <strong>{scout.sandbox_turns}</strong> · Heat:{" "}
              <strong
                style={{
                  color:
                    scout.heat_score >= 0.7
                      ? "var(--danger)"
                      : "var(--accent-ink)",
                }}
              >
                {scout.heat_score.toFixed(2)}
              </strong>
            </div>
            {scout.relationship_summary && (
              <div
                style={{
                  fontSize: "0.74rem",
                  color: "var(--ink2)",
                  background: "var(--raised)",
                  padding: "0.45rem 0.6rem",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                }}
              >
                💬 {scout.relationship_summary}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
