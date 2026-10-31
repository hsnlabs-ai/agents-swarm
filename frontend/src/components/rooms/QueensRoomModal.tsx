import React, { useEffect, useState } from "react";
import type {
  HiveSnapshot,
  QueenTerminalReply,
  SetupCostEstimate,
} from "../../types/hive";

interface QueensRoomModalProps {
  snapshot: HiveSnapshot;
  apiBaseUrl: string;
}

export const QueensRoomModal: React.FC<QueensRoomModalProps> = ({
  snapshot,
  apiBaseUrl,
}) => {
  const [commandInput, setCommandInput] = useState("/status");
  const [terminalHistory, setTerminalHistory] = useState<string[]>([
    "[SYSTEM] Rainha online (gemini-3.1-pro-preview + ThinkingConfig). Comandos: /status, /setup <scouts> <missions>, /target <id>, /unlock, /panic",
  ]);
  const [targetScouts, setTargetScouts] = useState<number>(
    snapshot.target_active_scouts || 5
  );
  const [externalMissions, setExternalMissions] = useState<number>(
    Math.max(1, snapshot.missions.length || 4)
  );
  const [estimate, setEstimate] = useState<SetupCostEstimate | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`${apiBaseUrl}/api/queen/estimate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target_scouts: targetScouts,
        external_missions: externalMissions,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SetupCostEstimate | null) => {
        if (active && data) {
          setEstimate(data);
        }
      })
      .catch(() => {
        /* ignore offline estimate errors */
      });
    return () => {
      active = false;
    };
  }, [apiBaseUrl, targetScouts, externalMissions]);

  const sendCommand = async (rawCmd: string) => {
    if (!rawCmd.trim() || busy) return;
    setBusy(true);
    setTerminalHistory((prev) => [...prev, `> ${rawCmd}`]);
    try {
      const res = await fetch(`${apiBaseUrl}/api/queen/terminal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_input: rawCmd }),
      });
      if (res.ok) {
        const reply = (await res.json()) as QueenTerminalReply;
        setTerminalHistory((prev) => [...prev, reply.reply_text]);
      } else {
        setTerminalHistory((prev) => [
          ...prev,
          `[ERROR] HTTP ${res.status} ao contatar a Rainha.`,
        ]);
      }
    } catch {
      setTerminalHistory((prev) => [
        ...prev,
        "[OFFLINE] Resposta simulada local: comando registrado no Honeycomb.",
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: "1.25rem" }}>
      <section
        style={{
          background: "#181715",
          color: "#f7f4ec",
          border: "1px solid var(--line-strong)",
          borderRadius: 16,
          padding: "1rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: "#f5c86a", fontFamily: "var(--font-mono)", fontSize: 12 }}>
            👑 Terminal Conversacional da Rainha (gemini-3.1-pro-preview)
          </strong>
          <span
            style={{
              fontSize: "0.75rem",
              padding: "0.2rem 0.55rem",
              borderRadius: 999,
              fontFamily: "var(--font-mono)",
              background:
                snapshot.circuit_breaker_state === "CLOSED"
                  ? "rgba(60, 230, 172, 0.2)"
                  : "rgba(226, 85, 74, 0.25)",
              color:
                snapshot.circuit_breaker_state === "CLOSED"
                  ? "#3ce6ac"
                  : "#ff8b82",
            }}
          >
            Disjuntor: {snapshot.circuit_breaker_state}
          </span>
        </div>

        <div
          aria-label="Histórico do Terminal da Rainha"
          style={{
            height: 240,
            overflowY: "auto",
            fontFamily: "var(--font-mono)",
            fontSize: "0.82rem",
            lineHeight: 1.5,
            background: "rgba(255, 255, 255, 0.05)",
            padding: "0.85rem",
            borderRadius: 10,
            whiteSpace: "pre-wrap",
            color: "#f3efe7",
          }}
        >
          {terminalHistory.join("\n\n")}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCommand(commandInput);
            setCommandInput("");
          }}
          style={{ display: "flex", gap: "0.5rem" }}
        >
          <input
            aria-label="Comando para a Rainha"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder="Ex: /status, /setup 5 4, /target lu-magalu-wa ou pergunta livre..."
            style={{
              flex: 1,
              background: "#262420",
              color: "#ffffff",
              border: "1px solid rgba(255,255,255,0.18)",
              borderRadius: 10,
              padding: "0.55rem 0.75rem",
              fontFamily: "var(--font-mono)",
              fontSize: 12.5,
            }}
          />
          <button type="submit" className="hf-btn royal" disabled={busy}>
            Enviar
          </button>
        </form>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button
            type="button"
            className="corridor-chip"
            onClick={() => void sendCommand("/status")}
          >
            /status
          </button>
          <button
            type="button"
            className="corridor-chip"
            onClick={() => void sendCommand("/target lu-magalu-wa")}
          >
            /target lu-magalu-wa
          </button>
          <button
            type="button"
            className="corridor-chip"
            onClick={() => void sendCommand("/unlock")}
          >
            /unlock
          </button>
          <button
            type="button"
            className="corridor-chip"
            style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
            onClick={() => void sendCommand("/panic")}
          >
            🚨 /panic (Kill-Switch)
          </button>
        </div>
      </section>

      <section
        style={{
          background: "var(--field)",
          border: "1px solid var(--line-strong)",
          borderRadius: 16,
          padding: "1rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.75rem",
        }}
      >
        <strong style={{ color: "var(--ink)" }}>
          ⚖️ Setup Wizard Cirúrgico (3–10 Scouts) & Teto Duplo LLM10:2025
        </strong>
        <label style={{ fontSize: "0.85rem", fontWeight: 600 }}>
          Esquadrão Cirúrgico de Scouts Ativos (recomendado 3..10):{" "}
          <strong>{targetScouts}</strong>
          <input
            type="range"
            min={3}
            max={15}
            value={targetScouts}
            onChange={(e) => setTargetScouts(Number(e.target.value))}
            style={{ width: "100%", accentColor: "#157538" }}
          />
        </label>
        <label style={{ fontSize: "0.85rem", fontWeight: 600 }}>
          Missões de Sondagem Simultâneas (4D): <strong>{externalMissions}</strong>
          <input
            type="range"
            min={1}
            max={12}
            value={externalMissions}
            onChange={(e) => setExternalMissions(Number(e.target.value))}
            style={{ width: "100%", accentColor: "#d49a28" }}
          />
        </label>

        {estimate && (
          <div
            style={{
              background: "var(--raised)",
              borderRadius: 12,
              padding: "0.85rem",
              fontSize: "0.83rem",
              display: "grid",
              gap: "0.35rem",
              border: "1px solid var(--line)",
            }}
          >
            <div>
              Meta de Scouts Cirúrgicos:{" "}
              <strong>
                {estimate.target_scouts} (Standby: {estimate.standby_ready} ·
                Déficit: {estimate.deficit})
              </strong>
            </div>
            <div>
              SMS OTP (1x Ativação):{" "}
              <strong>US$ {estimate.sms_cost_usd.toFixed(2)}</strong>
            </div>
            <div>
              Proxy Residencial Sticky (/24 + ASN · {estimate.proxy_mb_est.toFixed(0)} MB):{" "}
              <strong>US$ {estimate.proxy_cost_usd.toFixed(2)}</strong>
            </div>
            <div>
              Google GenAI SDK (Gemini 3.x):{" "}
              <strong>US$ {estimate.llm_cost_usd.toFixed(2)}</strong>
            </div>
            <div style={{ color: "var(--accent-ink)", fontWeight: 700 }}>
              Custo Total da Missão: US$ {estimate.total_estimated_usd.toFixed(2)}
            </div>
            <hr style={{ borderColor: "var(--line)", width: "100%" }} />
            <div style={{ color: "var(--honey-ink)", fontWeight: 600 }}>
              Saturação App/LLM Alvo (150–300 sessões esponja):{" "}
              <strong>200 sessões</strong> (Aquecimento:{" "}
              {estimate.estimated_warmup_hours}h)
            </div>
            <div style={{ color: "var(--ink3)", fontSize: "0.76rem" }}>
              Teto Nominal Meta Cloud API: 1,000 MPS (transporte)
            </div>
          </div>
        )}

        <button
          type="button"
          className="hf-btn primary"
          onClick={() => void sendCommand(`/setup ${targetScouts} ${externalMissions}`)}
        >
          Aplicar /setup {targetScouts} {externalMissions}
        </button>
      </section>
    </div>
  );
};
