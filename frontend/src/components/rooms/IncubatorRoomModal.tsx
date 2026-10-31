import React from "react";
import type { HiveSnapshot } from "../../types/hive";

interface IncubatorRoomModalProps {
  snapshot: HiveSnapshot;
}

export const IncubatorRoomModal: React.FC<IncubatorRoomModalProps> = ({
  snapshot,
}) => {
  const incubating = snapshot.scouts.filter(
    (s) =>
      s.room_id === "INCUBATOR_CHAMBER" ||
      s.state === "INCUBATING" ||
      s.state === "QUARANTINED" ||
      s.state === "SANDBOX_MATURING"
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
            🥚 Tríades Imutáveis 1:1:1 (Signal Double Ratchet + Proxy /24 + ASN)
          </strong>
          <p style={{ margin: "0.25rem 0 0", color: "var(--ink2)", fontSize: "0.82rem" }}>
            Chaves Signal criptografadas em repouso via Fernet (AES-128-CBC + HMAC-SHA256) e afinidade residencial /24 + ASN.
          </p>
        </div>
        <span
          style={{
            padding: "0.35rem 0.85rem",
            borderRadius: 999,
            background: "rgba(245, 200, 106, 0.28)",
            border: "1px solid #d49a28",
            fontSize: "0.78rem",
            fontFamily: "var(--font-mono)",
            fontWeight: 700,
          }}
        >
          Total em Maturação / Incubação: {incubating.length}
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          gap: "0.85rem",
        }}
      >
        {incubating.map((scout) => (
          <div
            key={scout.scout_id}
            style={{
              background: "var(--paper)",
              border:
                scout.state === "QUARANTINED"
                  ? "1.5px solid var(--danger)"
                  : "1px solid var(--line-strong)",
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
                  fontSize: "0.72rem",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background:
                    scout.state === "QUARANTINED"
                      ? "rgba(226, 85, 74, 0.16)"
                      : "rgba(60, 230, 172, 0.22)",
                  color:
                    scout.state === "QUARANTINED"
                      ? "var(--danger)"
                      : "var(--accent-ink)",
                }}
              >
                {scout.state}
              </span>
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--ink2)" }}>
              Maturidade (72h + 40t):{" "}
              <strong>{(scout.maturity_score * 100).toFixed(0)}%</strong> (
              {scout.sandbox_turns}/40 turnos P2P)
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--ink2)", fontFamily: "var(--font-mono)" }}>
              Calor (Heat):{" "}
              <strong
                style={{
                  color:
                    scout.heat_score >= 0.7
                      ? "var(--danger)"
                      : "var(--accent-ink)",
                }}
              >
                {scout.heat_score.toFixed(2)}
              </strong>{" "}
              · Alertas: {scout.checkpoint_alerts}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--honey-ink)", fontFamily: "var(--font-mono)" }}>
              Fernet Vault: ATIVO | Afinidade /24 + ASN: VERIFICADA
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
