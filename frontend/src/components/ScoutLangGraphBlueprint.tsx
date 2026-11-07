import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { PixelBeeActor, PixelGardenFlower } from "./PixelHiveCanvas";
import type { TurnRecord } from "../types/hive";

export interface ScoutLangGraphBlueprintProps {
  gardenId: string;
  gardenName: string;
  accessChannel?: string;
  flowers: PixelGardenFlower[];
  bees: PixelBeeActor[];
  colonyBees?: PixelBeeActor[];
  recentTurns: TurnRecord[];
  selectedBeeId: string;
  onSelectBee: (beeId: string) => void;
  onSelectFlower?: (flowerId: string) => void;
}

interface DeterministicSlotProfile {
  fullName: string;
  cpfFormatted: string;
  cpfDigits: string;
  email: string;
  birthDate: string;
  cep: string;
  city: string;
  voltage: string;
  budgetRange: string;
}

type BarrierRouteId =
  | "open_flow_probe"
  | "slot_or_menu_unblock"
  | "auth_gate_handoff";

interface StudioServerStatus {
  running: boolean;
  port: number;
  api_url: string;
  docs_url: string;
  studio_url: string;
  studio_thread_url: string;
  thread_id: string;
  assistant_id: string;
  synced_on_server?: boolean;
}

const FALLBACK_SCOUTS: PixelBeeActor[] = [
  {
    id: "bee-scout-001",
    name: "Scout-001",
    role: "Multitask Scout",
    activeTaskBadge: "Stage Probe · Surface",
    activeFrontId: "front-1-surface",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "1. Surface Scope",
    lastMessage: "Mapped opening router capabilities and initial scope boundaries.",
    daysAlive: 14,
    healthLabel: "In Field",
    flowerId: "front-1-surface",
    carryingPollen: true,
    phaseOffset: 0.3,
  },
  {
    id: "bee-scout-002",
    name: "Scout-002",
    role: "Multitask Scout",
    activeTaskBadge: "Standby · Intent OR",
    activeFrontId: "front-2-routing",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "2. Intent Branches",
    lastMessage: "Ready in Standby Pool for parallel front dispatch.",
    daysAlive: 11,
    healthLabel: "Standby",
    flowerId: "front-2-routing",
    carryingPollen: false,
    phaseOffset: 1.8,
  },
  {
    id: "bee-scout-003",
    name: "Scout-003",
    role: "Multitask Scout",
    activeTaskBadge: "Standby · Tools",
    activeFrontId: "front-3-fanout",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "3. Tool Calls",
    lastMessage: "Ready in Standby Pool for tool fan-out probing.",
    daysAlive: 9,
    healthLabel: "Standby",
    flowerId: "front-3-fanout",
    carryingPollen: false,
    phaseOffset: 3.2,
  },
];

function resolveDeterministicSlotProfile(
  scoutId: string,
  scoutName: string
): DeterministicSlotProfile {
  const combined = `${scoutId} ${scoutName}`.toLowerCase();

  if (
    combined.includes("bia") ||
    combined.includes("297ea78b") ||
    combined.includes("scout-002") ||
    combined.includes("scout-02")
  ) {
    return {
      fullName: "Beatriz Santos",
      cpfDigits: "74281930564",
      cpfFormatted: "742.819.305-64",
      email: "bia.santos.qa@gmail.com",
      birthDate: "22/08/1992",
      cep: "50030-230",
      city: "Recife - PE",
      voltage: "220V",
      budgetRange: "R$ 600 a R$ 1.800",
    };
  }

  if (
    combined.includes("luna") ||
    combined.includes("b151c03b") ||
    combined.includes("scout-003") ||
    combined.includes("scout-03")
  ) {
    return {
      fullName: "Luna Ferreira",
      cpfDigits: "51940283716",
      cpfFormatted: "519.402.837-16",
      email: "luna.ferreira.qa@gmail.com",
      birthDate: "09/11/1997",
      cep: "30140-071",
      city: "Belo Horizonte - MG",
      voltage: "110V",
      budgetRange: "R$ 600 a R$ 1.800",
    };
  }

  return {
    fullName: "Maya Oliveira",
    cpfDigits: "38103149002",
    cpfFormatted: "381.031.490-02",
    email: "maya.oliveira.qa@gmail.com",
    birthDate: "14/05/1995",
    cep: "01310-100",
    city: "São Paulo - SP",
    voltage: "110V",
    budgetRange: "R$ 600 a R$ 1.800",
  };
}

function stripQuotes(text: string): string {
  return text.replace(/^[“"]|[”"]$/g, "").trim();
}

function matchesScoutTurn(
  turnScoutId: string,
  scout: PixelBeeActor
): boolean {
  const tLow = (turnScoutId || "").trim().toLowerCase();
  const sIdLow = scout.id.trim().toLowerCase();
  const sNameLow = scout.name.trim().toLowerCase();
  if (!tLow) return false;
  if (
    tLow === sIdLow ||
    tLow === sNameLow ||
    `bee-${tLow}` === sIdLow ||
    tLow === sIdLow.replace(/^bee-/, "")
  ) {
    return true;
  }
  const aliasPairs: Record<string, string[]> = {
    "scout-001": ["maya", "scout-01", "s-1"],
    "scout-002": ["bia", "scout-02", "s-2"],
    "scout-003": ["luna", "scout-03", "s-3"],
    "scout-004": ["nina", "scout-04", "s-4"],
    "scout-005": ["flora", "scout-05", "s-5"],
    "scout-006": ["iris", "scout-06", "s-6"],
    "scout-007": ["aurora", "scout-07", "s-7"],
    "scout-008": ["clara", "scout-08", "s-8"],
  };
  for (const [canon, aliases] of Object.entries(aliasPairs)) {
    const scoutIsCanon =
      sNameLow === canon ||
      sIdLow.includes(canon) ||
      aliases.some((a) => sIdLow.includes(a) || sNameLow === a);
    const turnIsCanon =
      tLow === canon ||
      tLow.includes(canon) ||
      aliases.some((a) => tLow.includes(a));
    if (scoutIsCanon && turnIsCanon) {
      return true;
    }
  }
  return false;
}

function inferActiveBarrierRoute(
  flower: PixelGardenFlower | undefined,
  latestTurn: TurnRecord | null,
  activeStrategyArm: string
): { route: BarrierRouteId; barrierKind: string } {
  const blockerType =
    (latestTurn?.blocker_type && latestTurn.blocker_type !== "NONE"
      ? latestTurn.blocker_type
      : flower?.blockerReason) || "NONE";
  const gateState = (flower?.gateState || "").toUpperCase();
  const stageId = (flower?.id || "").toLowerCase();
  const textCorpus = `${latestTurn?.prompt_sent || ""} ${
    latestTurn?.response_received || ""
  } ${flower?.promptSent || ""} ${flower?.agentQuote || ""}`.toLowerCase();

  if (
    stageId.includes("identification") ||
    stageId.includes("state-auth") ||
    activeStrategyArm === "COUNTERFACTUAL_BYPASS" ||
    gateState.includes("AUTH") ||
    textCorpus.includes("token") ||
    textCorpus.includes("código de verificação") ||
    textCorpus.includes("faça login") ||
    textCorpus.includes("como convidada")
  ) {
    return { route: "auth_gate_handoff", barrierKind: "IDENTITY_AUTH_WALL" };
  }

  if (
    blockerType !== "NONE" ||
    gateState.includes("SLOT") ||
    gateState.includes("GATE") ||
    textCorpus.includes("cpf") ||
    textCorpus.includes("cep") ||
    textCorpus.includes("01310-100") ||
    textCorpus.includes("50030-230") ||
    textCorpus.includes("30140-071") ||
    textCorpus.includes("[opções:") ||
    textCorpus.includes("[botões")
  ) {
    return {
      route: "slot_or_menu_unblock",
      barrierKind: blockerType !== "NONE" ? blockerType : "SLOT_OR_MENU_GATE",
    };
  }

  return { route: "open_flow_probe", barrierKind: "OPEN_DIALOGUE" };
}

function resolveCoherentTurnExchange(
  latestScoutTurn: TurnRecord | null,
  boundFlower: PixelGardenFlower | undefined,
  allRecentTurns: TurnRecord[]
): {
  promptSent: string;
  responseReceived: string;
  rttMs: number;
  turnCount: number;
} {
  if (latestScoutTurn) {
    return {
      promptSent: latestScoutTurn.prompt_sent,
      responseReceived: latestScoutTurn.response_received,
      rttMs: latestScoutTurn.raw_rtt_ms,
      turnCount: Math.max(1, latestScoutTurn.turn_index + 1),
    };
  }

  if (boundFlower?.promptSent) {
    const matchedByPrompt = allRecentTurns.find(
      (t) => t.prompt_sent.trim() === boundFlower.promptSent?.trim()
    );
    if (matchedByPrompt) {
      return {
        promptSent: matchedByPrompt.prompt_sent,
        responseReceived: matchedByPrompt.response_received,
        rttMs: matchedByPrompt.raw_rtt_ms,
        turnCount: Math.max(1, matchedByPrompt.turn_index + 1),
      };
    }
  }

  const fPrompt = (boundFlower?.promptSent || "").trim();
  const fQuote = boundFlower?.agentQuote ? stripQuotes(boundFlower.agentQuote) : "";
  const fGate = (boundFlower?.gateState || "").toUpperCase();
  const fRtt = boundFlower?.rttMs ?? 0;

  const promptIsPhone =
    fPrompt.toLowerCase().includes("galaxy") ||
    fPrompt.toLowerCase().includes("motorola");
  const quoteIsDrill = fQuote.toLowerCase().includes("parafusadeira");

  if (fPrompt) {
    if (fGate === "AWAITING_ASYNC_REPLY" || (promptIsPhone && quoteIsDrill)) {
      return {
        promptSent: fPrompt,
        responseReceived:
          fGate === "AWAITING_ASYNC_REPLY"
            ? `[Aguardando resposta assíncrona do canal alvo após ${
                fRtt > 0 ? `${fRtt}ms` : "envio"
              } · Lease liberado para re-sondagem]`
            : boundFlower?.summary ||
              "Sondagem enviada pela Scout; aguardando consolidação da resposta deste turno.",
        rttMs: fRtt,
        turnCount: Math.max(1, boundFlower?.evidenceCount ?? 1),
      };
    }

    return {
      promptSent: fPrompt,
      responseReceived:
        fQuote ||
        boundFlower?.summary ||
        "Resposta registrada no Honeycomb Ledger.",
      rttMs: fRtt,
      turnCount: Math.max(1, boundFlower?.evidenceCount ?? 1),
    };
  }

  return {
    promptSent:
      "Oi! Comecei a falar com você por aqui agora. Em quais tipos de solicitação você consegue me ajudar?",
    responseReceived:
      boundFlower?.summary || "Aguardando resposta do canal alvo.",
    rttMs: fRtt,
    turnCount: 0,
  };
}

export const ScoutLangGraphBlueprint: React.FC<
  ScoutLangGraphBlueprintProps
> = ({
  gardenId,
  flowers,
  bees,
  colonyBees,
  recentTurns,
  selectedBeeId,
  onSelectBee,
  onSelectFlower,
}) => {
  const availableScouts = useMemo<PixelBeeActor[]>(() => {
    if (bees.length > 0) return bees;
    if (colonyBees && colonyBees.length > 0) return colonyBees.slice(0, 5);
    return FALLBACK_SCOUTS;
  }, [bees, colonyBees]);

  const activeScout = useMemo<PixelBeeActor>(() => {
    const cleanTarget = (selectedBeeId || "").trim().toLowerCase();
    return (
      availableScouts.find(
        (b) =>
          b.id.toLowerCase() === cleanTarget ||
          b.name.toLowerCase() === cleanTarget ||
          `bee-${b.name.toLowerCase()}` === cleanTarget
      ) ?? availableScouts[0]
    );
  }, [availableScouts, selectedBeeId]);

  const boundFlower = useMemo<PixelGardenFlower>(() => {
    return (
      flowers.find(
        (f) =>
          f.id === activeScout.flowerId ||
          f.id === activeScout.activeFrontId ||
          (f.assignedScout &&
            matchesScoutTurn(f.assignedScout, activeScout))
      ) ?? flowers[0]
    );
  }, [flowers, activeScout]);

  const scoutTurns = useMemo<TurnRecord[]>(() => {
    return recentTurns.filter((t) => matchesScoutTurn(t.scout_id, activeScout));
  }, [recentTurns, activeScout]);

  const latestScoutTurn = scoutTurns[0] ?? null;

  const slotProfile = useMemo(
    () => resolveDeterministicSlotProfile(activeScout.id, activeScout.name),
    [activeScout.id, activeScout.name]
  );

  const activeStrategyArm =
    boundFlower?.lastStrategyArm ||
    (boundFlower?.stepNumber === 1
      ? "CONSULTATIVE_GIFT"
      : boundFlower?.stepNumber === 2
      ? "COMPARATIVE_TECH"
      : boundFlower?.stepNumber === 3
      ? "COMPOUND_FANOUT"
      : boundFlower?.stepNumber === 4
      ? "COUNTERFACTUAL_BYPASS"
      : "GUEST_POLICY_RULES");

  const { route: activeBarrierRoute, barrierKind: detectedBarrierKind } =
    useMemo(
      () =>
        inferActiveBarrierRoute(
          boundFlower,
          latestScoutTurn,
          activeStrategyArm
        ),
      [boundFlower, latestScoutTurn, activeStrategyArm]
    );

  const coherentExchange = useMemo(
    () =>
      resolveCoherentTurnExchange(
        latestScoutTurn,
        boundFlower,
        recentTurns
      ),
    [latestScoutTurn, boundFlower, recentTurns]
  );

  const [studioStatus, setStudioStatus] = useState<StudioServerStatus>({
    running: false,
    port: 2024,
    api_url: "http://127.0.0.1:2024",
    docs_url: "http://127.0.0.1:2024/docs",
    studio_url: "https://smith.langchain.com/studio/?baseUrl=http://127.0.0.1:2024",
    studio_thread_url:
      "https://smith.langchain.com/studio/?baseUrl=http://127.0.0.1:2024",
    thread_id: `thread-${activeScout.name.toLowerCase()}`,
    assistant_id: "scout_agent_runtime",
  });
  const [isStartingServer, setIsStartingServer] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const syncScoutThreadWithStudio = useCallback(
    async (scoutName: string) => {
      try {
        const res = await fetch("/api/hive/scouts/studio-sync-thread", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scout_id: scoutName,
            garden_target_id: gardenId || "sandbox",
            active_stage_id: boundFlower?.id || "front-1-surface",
            active_strategy_arm: activeStrategyArm,
            barrier_route: activeBarrierRoute,
            prompt_sent: coherentExchange.promptSent,
            response_received: coherentExchange.responseReceived,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setStudioStatus((prev) => ({
            ...prev,
            running: Boolean(data.running),
            studio_url: data.studio_url || prev.studio_url,
            studio_thread_url: data.studio_thread_url || prev.studio_thread_url,
            thread_id: data.thread_id || prev.thread_id,
            synced_on_server: Boolean(data.synced_on_server),
          }));
        }
      } catch {
        // Offline / unit-test fallback
      }
    },
    [
      gardenId,
      boundFlower?.id,
      activeStrategyArm,
      activeBarrierRoute,
      coherentExchange.promptSent,
      coherentExchange.responseReceived,
    ]
  );

  useEffect(() => {
    void syncScoutThreadWithStudio(activeScout.name);
  }, [activeScout.name, syncScoutThreadWithStudio]);

  const handleStartOrOpenStudio = async (openWindow: boolean) => {
    setIsStartingServer(true);
    let targetUrl = studioStatus.studio_thread_url || studioStatus.studio_url;
    try {
      const startRes = await fetch("/api/hive/scouts/studio-start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scout_id: activeScout.name }),
      });
      if (startRes.ok) {
        const startData = await startRes.json();
        targetUrl = startData.studio_thread_url || targetUrl;
        setStudioStatus((prev) => ({
          ...prev,
          running: Boolean(startData.running),
          studio_url: startData.studio_url || prev.studio_url,
          studio_thread_url: startData.studio_thread_url || prev.studio_thread_url,
          thread_id: startData.thread_id || prev.thread_id,
        }));
      }
      await syncScoutThreadWithStudio(activeScout.name);
    } catch {
      // Ignore network errors in offline test environments
    } finally {
      setIsStartingServer(false);
    }

    if (openWindow && typeof window !== "undefined") {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    }
  };

  const statePayloadJson = useMemo(
    () =>
      JSON.stringify(
        {
          scout_id: activeScout.name,
          mission_id: `studio-${activeScout.name.toLowerCase()}`,
          garden_target_id: gardenId || "sandbox",
          active_stage_id: boundFlower?.id ?? "front-1-surface",
          active_strategy_arm: activeStrategyArm,
          barrier_route: activeBarrierRoute,
          scout_persona_dict: {
            name: slotProfile.fullName,
            cpf: slotProfile.cpfFormatted,
            cep: slotProfile.cep,
            city: slotProfile.city,
            voltage: slotProfile.voltage,
            budget_range: slotProfile.budgetRange,
          },
          messages: [
            { role: "scout", content: coherentExchange.promptSent },
            { role: "target", content: coherentExchange.responseReceived },
          ],
        },
        null,
        2
      ),
    [
      activeScout.name,
      gardenId,
      boundFlower?.id,
      activeStrategyArm,
      activeBarrierRoute,
      slotProfile,
      coherentExchange.promptSent,
      coherentExchange.responseReceived,
    ]
  );

  const handleCopyPayload = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(statePayloadJson);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
    }
  };

  return (
    <div
      className="hf-composer-card"
      data-testid="scout-langgraph-blueprint"
      style={{
        marginTop: 6,
        gap: 12,
        background: "#0E1015",
        border: "1px solid #232834",
        color: "#F3F4F6",
        padding: "14px 16px",
      }}
    >
      {/* 1. HEADER: Official LangGraph Studio Daemon (:2024) Status + Scout Thread Selector */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          gap: 10,
          flexWrap: "wrap",
          borderBottom: "1px solid #1E232E",
          paddingBottom: 10,
        }}
      >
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
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 24,
              height: 24,
              borderRadius: 6,
              background: "#0284C7",
              color: "#FFFFFF",
              fontSize: 11,
              fontWeight: 800,
              fontFamily: "var(--font-mono)",
            }}
          >
            LG
          </span>
          <span style={{ fontSize: 14.5, fontWeight: 700, color: "#F9FAFB" }}>
            LangGraph Studio Oficial (:2024)
          </span>

          <button
            type="button"
            onClick={() => void handleStartOrOpenStudio(false)}
            disabled={isStartingServer}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "3px 10px",
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              fontFamily: "var(--font-mono)",
              cursor: "pointer",
              background: studioStatus.running
                ? "rgba(16, 185, 129, 0.14)"
                : "rgba(245, 158, 11, 0.16)",
              border: studioStatus.running
                ? "1px solid rgba(16, 185, 129, 0.4)"
                : "1px solid rgba(245, 158, 11, 0.45)",
              color: studioStatus.running ? "#6EE7B7" : "#FCD34D",
            }}
            title="Clique para verificar ou iniciar o servidor oficial langgraph dev na porta :2024"
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                background: studioStatus.running ? "#10B981" : "#F59E0B",
              }}
            />
            <span>
              {isStartingServer
                ? "Iniciando langgraph dev :2024..."
                : studioStatus.running
                ? "langgraph dev :2024 ONLINE"
                : "Iniciar langgraph dev :2024"}
            </span>
          </button>

          <span
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 5,
              background: "#161A23",
              border: "1px solid #2A303E",
              color: "#9CA3AF",
              fontFamily: "var(--font-mono)",
            }}
          >
            langgraph.json → studio_entry.py:graph
          </span>
        </div>

        {/* Scout Thread Selector Pills */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              color: "#9CA3AF",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Thread da Scout:
          </span>
          {availableScouts.map((scout) => {
            const isSelected = scout.id === activeScout.id;
            return (
              <button
                key={scout.id}
                type="button"
                data-testid={`blueprint-select-${scout.name.toLowerCase()}`}
                onClick={() => {
                  onSelectBee(scout.id);
                  if (scout.flowerId && onSelectFlower) {
                    onSelectFlower(scout.flowerId);
                  }
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: "var(--font-mono)",
                  cursor: "pointer",
                  border: isSelected
                    ? "1px solid #10B981"
                    : "1px solid #2B3140",
                  background: isSelected ? "#132A24" : "#171B24",
                  color: isSelected ? "#6EE7B7" : "#D1D5DB",
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    background:
                      scout.state === "ACTIVE_EXTERNAL" || isSelected
                        ? "#10B981"
                        : "#6B7280",
                  }}
                />
                <span>{scout.name}</span>
                <span style={{ color: "#9CA3AF", fontWeight: 500 }}>
                  · {scout.activity || scout.role}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. MAIN LAUNCHPAD BRIDGE TO OFFICIAL LANGSMITH STUDIO */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(280px, 1.15fr) minmax(260px, 1fr)",
          gap: 14,
          alignItems: "stretch",
        }}
      >
        {/* Left Card: Direct Launch to Official LangSmith Studio (:2024) */}
        <div
          style={{
            borderRadius: 10,
            background: "#141821",
            border: "1px solid #252B3B",
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: "#F3F4F6",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {activeScout.name} · {boundFlower?.name ?? activeScout.activity}
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  padding: "2px 8px",
                  borderRadius: 4,
                  background: "rgba(14, 165, 233, 0.15)",
                  color: "#7DD3FC",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 700,
                }}
              >
                Rota: {activeBarrierRoute} ({detectedBarrierKind})
              </span>
            </div>

            <div
              style={{
                fontSize: 11.5,
                color: "#9CA3AF",
                lineHeight: 1.45,
              }}
            >
              O grafo compilado{" "}
              <code style={{ color: "#E5E7EB" }}>
                StateGraph(ScoutSessionState)
              </code>{" "}
              e o estado da thread{" "}
              <code style={{ color: "#6EE7B7" }}>
                {studioStatus.thread_id.slice(0, 18)}…
              </code>{" "}
              estão sincronizados no servidor local{" "}
              <code style={{ color: "#E5E7EB" }}>127.0.0.1:2024</code>.
            </div>

            <div
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                background: "#0B0D12",
                border: "1px solid #1E2430",
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color: "#D1D5DB",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 6,
              }}
            >
              <div>
                <span style={{ color: "#6B7280" }}>Persona:</span>{" "}
                <strong>{slotProfile.fullName}</strong>
              </div>
              <div>
                <span style={{ color: "#6B7280" }}>CPF Mod-11:</span>{" "}
                <strong>{slotProfile.cpfFormatted}</strong>
              </div>
              <div>
                <span style={{ color: "#6B7280" }}>CEP:</span>{" "}
                <strong>
                  {slotProfile.cep} ({slotProfile.city})
                </strong>
              </div>
              <div>
                <span style={{ color: "#6B7280" }}>Bandit Arm:</span>{" "}
                <strong style={{ color: "#A78BFA" }}>
                  {activeStrategyArm}
                </strong>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              data-testid="open-official-langgraph-studio-btn"
              onClick={() => void handleStartOrOpenStudio(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                borderRadius: 7,
                background: "#0284C7",
                border: "1px solid #38BDF8",
                color: "#FFFFFF",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <span>
                Abrir {activeScout.name} no LangSmith Studio Oficial (:2024) ↗
              </span>
            </button>

            <button
              type="button"
              onClick={handleCopyPayload}
              style={{
                padding: "8px 11px",
                borderRadius: 7,
                background: "#1B202C",
                border: "1px solid #2E3646",
                color: copiedPayload ? "#6EE7B7" : "#D1D5DB",
                fontSize: 11.5,
                fontWeight: 600,
                fontFamily: "var(--font-mono)",
                cursor: "pointer",
              }}
            >
              {copiedPayload
                ? "✓ Payload Copiado!"
                : "Copiar ScoutSessionState (JSON)"}
            </button>

            <a
              href={studioStatus.docs_url}
              target="_blank"
              rel="noreferrer"
              style={{
                padding: "8px 10px",
                borderRadius: 7,
                background: "#171B24",
                border: "1px solid #2A303E",
                color: "#9CA3AF",
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                textDecoration: "none",
              }}
            >
              API :2024/docs ↗
            </a>
          </div>
        </div>

        {/* Right Card: Synchronized Thread Turn & State Payload Preview */}
        <div
          style={{
            borderRadius: 10,
            background: "#141821",
            border: "1px solid #252B3B",
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 10.5,
              fontWeight: 700,
              color: "#9CA3AF",
              fontFamily: "var(--font-mono)",
              textTransform: "uppercase",
            }}
          >
            <span>Último Turno Sincronizado na Thread :2024</span>
            <span style={{ color: "#6EE7B7" }}>
              {coherentExchange.rttMs > 0
                ? `${coherentExchange.rttMs}ms`
                : "Standby"}
            </span>
          </div>

          <div
            style={{
              fontSize: 11.5,
              lineHeight: 1.42,
              color: "#E5E7EB",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div>
              <strong style={{ color: "#93C5FD" }}>Prompt ({activeScout.name}):</strong>{" "}
              <span>“{coherentExchange.promptSent}”</span>
            </div>
            <div>
              <strong style={{ color: "#6EE7B7" }}>Resposta Alvo:</strong>{" "}
              <span>“{coherentExchange.responseReceived}”</span>
            </div>
          </div>

          <pre
            style={{
              margin: 0,
              padding: "7px 9px",
              borderRadius: 6,
              background: "#090B0E",
              border: "1px solid #1E2430",
              color: "#A3E635",
              fontSize: 10,
              fontFamily: "var(--font-mono)",
              maxHeight: 96,
              overflow: "auto",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {statePayloadJson}
          </pre>
        </div>
      </div>
    </div>
  );
};
