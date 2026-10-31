import React from "react";
import type { HiveSnapshot } from "../../types/hive";

interface StandbyRoomModalProps {
  snapshot: HiveSnapshot;
}

export const StandbyRoomModal: React.FC<StandbyRoomModalProps> = ({
  snapshot,
}) => {
  const standbyScouts = snapshot.scouts.filter(
    (s) => s.state === "STANDBY_READY" || s.room_id === "STANDBY_CHAMBER"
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
            🛡️ Pool de Reserva Quente (+60% Standby — Failover &lt; 5 Segundos)
          </strong>
          <p style={{ margin: "0.25rem 0 0", color: "var(--ink2)", fontSize: "0.82rem" }}>
            Scouts graduados (&ge; 72h de idade e &ge; 40 turnos P2P multimodais) prontos para promoção atômica ou rotação preventiva de calor (heat &ge; 0.70).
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
          Prontos em Standby: {standbyScouts.length}
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          gap: "0.85rem",
        }}
      >
        {standbyScouts.map((scout) => (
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
                {scout.scout_id}
              </strong>
              <span
                style={{
                  color: "var(--accent-ink)",
                  fontSize: "0.74rem",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 700,
                  background: "rgba(60, 230, 172, 0.22)",
                  padding: "2px 8px",
                  borderRadius: 999,
                }}
              >
                STANDBY_READY
              </span>
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--ink2)" }}>
              Turnos Sandbox: <strong>{scout.sandbox_turns}</strong> | Score:{" "}
              <strong>{(scout.maturity_score * 100).toFixed(0)}%</strong> | Heat:{" "}
              <strong>{scout.heat_score.toFixed(2)}</strong>
            </div>
            {scout.relationship_summary && (
              <div
                style={{
                  fontSize: "0.75rem",
                  color: "var(--ink2)",
                  background: "var(--raised)",
                  padding: "0.45rem 0.6rem",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                }}
              >
                {scout.relationship_summary}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
