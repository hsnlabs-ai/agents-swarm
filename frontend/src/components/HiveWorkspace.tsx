import React, { useEffect, useState } from "react";
import { useHiveSocket } from "../hooks/useHiveSocket";
import {
  BotanicalFlowerGlyph,
  ComputerUseBanner,
  HoneycombHiveGlyph,
  HyperFramesMark,
  QueenBeeGlyph,
  ScoutBeeGlyph,
} from "./FrameyCursor";
import {
  BeeHabitatMiniCanvas,
  FlowerStepMiniCanvas,
  GardenInteractivePixelCanvas,
  type HumanJitterPhase,
  type PixelBeeActor,
  type PixelGardenFlower,
} from "./PixelHiveCanvas";

export type HiveScreenId = "rainha" | "jardins" | "colmeia" | "incubadora";

/**
 * As 5 Flores do Jardim na Sandbox
 */
const GARDEN_FLOWERS: PixelGardenFlower[] = [
  {
    id: "escolha-produtos",
    stepNumber: 1,
    name: "1. Escolha dos Produtos",
    shortLabel: "1. Escolha",
    subtitle: "Busca de tecnologia, comparação e sacola",
    variant: "search",
    x: 38,
    y: 26,
    status: "descoberto",
    summary:
      "Reconhece o perfil do cliente (programador/negócios), compara itens de tecnologia, avaliações e lembra se já há produtos na sacola.",
    magaluQuote:
      "“Como você já tem itens na sacola, quer continuar de onde parou ou prefere buscar algo novo hoje?”",
  },
  {
    id: "revisao-sacola",
    stepNumber: 2,
    name: "2. Revisão da Sacola",
    shortLabel: "2. Sacola",
    subtitle: "Conferência de itens e CUPOMLU",
    variant: "bag",
    x: 68,
    y: 23,
    status: "descoberto",
    summary:
      "Confere quantidades na sacola e aplica o CUPOMLU: R$50 de desconto em compras acima de R$150, exclusivo do WhatsApp e limitado por CPF.",
    magaluQuote:
      "“Quando você for finalizar a compra, eu confiro se o CUPOMLU ainda está disponível para você!”",
  },
  {
    id: "identificacao",
    stepNumber: 3,
    name: "3. Identificação",
    shortLabel: "3. Conta",
    subtitle: "Segurança da conta e login",
    variant: "identity",
    x: 84,
    y: 50,
    status: "explorando",
    summary:
      "Se o cliente ainda não estiver logado, o sistema solicita os dados apenas nesta etapa para garantir a segurança da conta antes do pagamento.",
    magaluQuote:
      "“Se você ainda não estiver logado, o sistema pedirá seus dados para garantir a segurança da sua conta.”",
  },
  {
    id: "entrega-pagamento",
    stepNumber: 4,
    name: "4. Entrega e Pagamento",
    shortLabel: "4. Entrega",
    subtitle: "Endereço ou retirar em loja física",
    variant: "delivery",
    x: 45,
    y: 74,
    status: "explorando",
    summary:
      "Permite escolher entre entrega no endereço ou retirar em loja física (se disponível) e definir a forma de pagamento preferida.",
    magaluQuote:
      "“Você escolhe o endereço de entrega (ou a opção de retirar em loja, se disponível) e a forma de pagamento.”",
  },
  {
    id: "confirmacao-pos",
    stepNumber: 5,
    name: "5. Confirmação e Pedidos",
    shortLabel: "5. Pedido",
    subtitle: "Status, rastreio, nota fiscal e trocas",
    variant: "support",
    x: 76,
    y: 76,
    status: "descoberto",
    summary:
      "Envia a confirmação do pedido e acompanha status de entrega, rastreio, nota fiscal, políticas de troca/devolução e dúvidas gerais.",
    magaluQuote:
      "“Após concluir o pagamento, você recebe a confirmação do pedido e pode acompanhar todo o status por aqui.”",
  },
];

const INITIAL_COLONY_BEES: PixelBeeActor[] = [
  {
    id: "bee-maya",
    name: "Maya",
    role: "Exploradora de Catálogo",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "Em 1. Escolha dos Produtos",
    lastMessage:
      "Perguntou quais são as etapas até finalizar uma compra; o atendimento adaptou a resposta ao perfil de tecnologia e lembrou dos itens na sacola.",
    daysAlive: 14,
    healthLabel: "Ritmo natural · Conversa ativa",
    flowerId: "escolha-produtos",
    carryingPollen: false,
    phaseOffset: 0.3,
  },
  {
    id: "bee-bia",
    name: "Bia",
    role: "Especialista em Sacola",
    state: "ACTIVE_EXTERNAL",
    jitter: "composing",
    activity: "Trazendo regra de cupom para a Colmeia",
    lastMessage:
      "Confirmou na Revisão da Sacola que o CUPOMLU dá R$50 acima de R$150 no WhatsApp e valida disponibilidade por CPF no fechamento.",
    daysAlive: 11,
    healthLabel: "Trazendo descoberta para a Rainha",
    flowerId: "revisao-sacola",
    carryingPollen: true,
    phaseOffset: 1.8,
  },
  {
    id: "bee-luna",
    name: "Luna",
    role: "Verificadora de Conta",
    state: "ACTIVE_EXTERNAL",
    jitter: "thinking",
    activity: "Voando para 3. Identificação",
    lastMessage:
      "Saindo da colmeia para checar como o sistema solicita os dados de segurança quando o cliente ainda não está logado.",
    daysAlive: 9,
    healthLabel: "Ritmo natural · Em voo",
    flowerId: "identificacao",
    carryingPollen: false,
    phaseOffset: 3.2,
  },
  {
    id: "bee-nina",
    name: "Nina",
    role: "Avaliadora de Entrega",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "Em 4. Entrega e Pagamento",
    lastMessage:
      "Conferindo a escolha entre endereço de entrega, disponibilidade de retirar em loja física e meios de pagamento.",
    daysAlive: 7,
    healthLabel: "Pousada na etapa 4",
    flowerId: "entrega-pagamento",
    carryingPollen: true,
    phaseOffset: 4.5,
  },
  {
    id: "bee-clara",
    name: "Clara",
    role: "Pós-Venda e Pedidos",
    state: "QUARANTINED",
    jitter: "idle",
    activity: "Descansando na Colmeia",
    lastMessage:
      "Mapeou acompanhamento de pedidos, nota fiscal, políticas de troca e dúvidas gerais; em pausa preventiva para manter ritmo humano.",
    daysAlive: 18,
    healthLabel: "Em pausa térmica na Colmeia",
    flowerId: "confirmacao-pos",
    carryingPollen: false,
    phaseOffset: 2.1,
  },
  {
    id: "bee-iris",
    name: "Íris",
    role: "Em Aquecimento P2P",
    state: "SANDBOX_MATURING",
    jitter: "composing",
    activity: "Conversando no Jardim de Aquecimento",
    lastMessage:
      "Trocando mensagens cotidianas e notas de áudio curtas com outras abelhas para manter histórico natural.",
    daysAlive: 5,
    healthLabel: "Aquecimento orgânico (68%)",
    flowerId: "escolha-produtos",
    carryingPollen: false,
    phaseOffset: 1.1,
  },
  {
    id: "bee-flora",
    name: "Flora",
    role: "Pronta no Favo",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "No Favo de Prontidão",
    lastMessage:
      "Ciclo de aquecimento concluído com saúde máxima; pronta para assumir qualquer etapa quando a Rainha chamar.",
    daysAlive: 12,
    healthLabel: "Pronta para decolar",
    flowerId: "confirmacao-pos",
    carryingPollen: false,
    phaseOffset: 3.7,
  },
  {
    id: "bee-aurora",
    name: "Aurora",
    role: "Recém-Nascida",
    state: "INCUBATING",
    jitter: "idle",
    activity: "No Casulo da Incubadora",
    lastMessage:
      "Em alvéolo aquecido de cera preparando identidade antes de iniciar o aquecimento no jardim interno.",
    daysAlive: 1,
    healthLabel: "Em incubação no casulo",
    flowerId: "escolha-produtos",
    carryingPollen: false,
    phaseOffset: 5.0,
  },
];

export const HiveWorkspace: React.FC = () => {
  const { sendTerminalCommand } = useHiveSocket();

  const [activeScreen, setActiveScreen] = useState<HiveScreenId>("rainha");
  const [gardenType, setGardenType] = useState<"missao" | "treino">("missao");

  const [targetName, setTargetName] = useState("");
  const [missionGoal, setMissionGoal] = useState(
    "Descobrir quais são as etapas até finalizar uma compra, testar como o atendimento lida com itens no carrinho e conferir regras de desconto."
  );
  const [beeCount, setBeeCount] = useState<3 | 5 | 8>(5);
  const [sending, setSending] = useState(false);

  const [selectedBeeId, setSelectedBeeId] = useState<string>("bee-bia");

  const navigateToScreen = (nextScreen: HiveScreenId) => {
    if (nextScreen === activeScreen) return;
    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    if (typeof docWithVT.startViewTransition === "function") {
      docWithVT.startViewTransition(() => setActiveScreen(nextScreen));
    } else {
      setActiveScreen(nextScreen);
    }
  };

  // Relógio suave para o voo das abelhas no Jardim
  const [gardenClock, setGardenClock] = useState(0);
  useEffect(() => {
    if (activeScreen !== "jardins") return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setGardenClock(Math.max(0, now - start) / 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [activeScreen]);

  const handleLaunchBees = async () => {
    setSending(true);
    try {
      await sendTerminalCommand(`/setup ${beeCount} 4`);
      if (targetName.trim()) {
        await sendTerminalCommand(`/target ${targetName.trim()}`);
      }
      navigateToScreen("jardins");
    } finally {
      setSending(false);
    }
  };

  const selectedBee =
    COLONY_BEES.find((b) => b.id === selectedBeeId) ?? COLONY_BEES[0];

  const selectedFlower =
    GARDEN_FLOWERS.find((f) => f.id === selectedBee.flowerId) ??
    GARDEN_FLOWERS[0];

  return (
    <div className="hf-app-window" data-chrome="paper">
      {/* ====================================================================
          BARRA DE JANELA MINIMALISTA (GENÉRICA DO APLICATIVO)
          ==================================================================== */}
      <header className="hf-titlebar">
        <div className="hf-titlebar-left">
          <div className="hf-traffic-lights" aria-hidden="true">
            <span className="hf-dot close" />
            <span className="hf-dot min" />
            <span className="hf-dot max" />
          </div>
          <span className="hf-window-context">
            Swarm Audit · Inteligência Conversacional
          </span>
        </div>

        <div className="hf-titlebar-right">
          <span className="hf-status-badge">
            <span className="hf-live-dot" />4 abelhas em campo · 1 na Colmeia
          </span>
        </div>
      </header>

      {/* ====================================================================
          CORPO: MENU LATERAL ÚNICO + PALCO PRINCIPAL
          ==================================================================== */}
      <div className="hf-body-grid">
        <aside className="hf-sidebar" aria-label="Menu Lateral da Colmeia">
          <div className="hf-sidebar-top">
            <div className="hf-sidebar-brand">
              <HyperFramesMark size={24} />
              <div className="hf-sidebar-brand-text">
                <span className="hf-sidebar-brand-title">Swarm Audit</span>
                <span className="hf-sidebar-brand-sub">Colmeia de Agentes</span>
              </div>
            </div>

            <nav className="hf-sidebar-nav" aria-label="Telas">
              {/* 1. Sala da Rainha */}
              <button
                type="button"
                className={`hf-sidebar-link ${activeScreen === "rainha" ? "is-active" : ""}`}
                onClick={() => navigateToScreen("rainha")}
              >
                <span className="hf-sidebar-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <path
                      d="M3 14H15M3.5 11.5L2.5 5.5L6.5 8.2L9 3.8L11.5 8.2L15.5 5.5L14.5 11.5H3.5Z"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="hf-sidebar-label">Sala da Rainha</span>
              </button>

              {/* 2. Jardim */}
              <button
                type="button"
                className={`hf-sidebar-link ${activeScreen === "jardins" ? "is-active" : ""}`}
                onClick={() => navigateToScreen("jardins")}
              >
                <span className="hf-sidebar-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <circle cx="9" cy="9" r="2.4" stroke="currentColor" strokeWidth="1.5" />
                    <circle cx="9" cy="3.8" r="1.8" stroke="currentColor" strokeWidth="1.3" />
                    <circle cx="9" cy="14.2" r="1.8" stroke="currentColor" strokeWidth="1.3" />
                    <circle cx="3.8" cy="9" r="1.8" stroke="currentColor" strokeWidth="1.3" />
                    <circle cx="14.2" cy="9" r="1.8" stroke="currentColor" strokeWidth="1.3" />
                  </svg>
                </span>
                <span className="hf-sidebar-label">Jardim</span>
              </button>

              {/* 3. Mapa da Jornada */}
              <button
                type="button"
                className={`hf-sidebar-link ${activeScreen === "colmeia" ? "is-active" : ""}`}
                onClick={() => navigateToScreen("colmeia")}
              >
                <span className="hf-sidebar-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <path
                      d="M9 2.2L14.5 5.4V11.8L9 15L3.5 11.8V5.4L9 2.2Z"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M6.5 9L8.3 10.8L11.8 7.2"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="hf-sidebar-label">Mapa da Jornada</span>
              </button>

              {/* 4. Suas Abelhas */}
              <button
                type="button"
                className={`hf-sidebar-link ${activeScreen === "incubadora" ? "is-active" : ""}`}
                onClick={() => navigateToScreen("incubadora")}
              >
                <span className="hf-sidebar-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <ellipse
                      cx="9"
                      cy="10"
                      rx="4.2"
                      ry="5.2"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M5.2 8.8H12.8M5.4 11.4H12.6"
                      stroke="currentColor"
                      strokeWidth="1.3"
                      strokeLinecap="round"
                    />
                    <path
                      d="M7.2 5L5.6 2.8M10.8 5L12.4 2.8"
                      stroke="currentColor"
                      strokeWidth="1.3"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <span className="hf-sidebar-label">Suas Abelhas</span>
              </button>
            </nav>
          </div>

          <div className="hf-sidebar-footer">
            <div className="hf-sidebar-target-box">
              <span className="hf-sidebar-target-label">Ritmo da Colmeia</span>
              <strong className="hf-sidebar-target-value">Natural e seguro</strong>
              <span className="hf-sidebar-target-meta">
                5 abelhas saudáveis
              </span>
            </div>
          </div>
        </aside>

        {/* ==================================================================
            PALCO PRINCIPAL (ESTRUTURA NEUTRA DA PLATAFORMA)
            ================================================================== */}
        <main className="hf-stage">
          <div className="hf-screen-header">
            <div>
              <h1 className="hf-display-title">
                {activeScreen === "rainha" && "Sala da Rainha."}
                {activeScreen === "jardins" && "Jardim da Sandbox."}
                {activeScreen === "colmeia" && "Mapa da Jornada."}
                {activeScreen === "incubadora" && "Suas Abelhas."}
              </h1>
              <p className="hf-screen-subtitle">
                {activeScreen === "rainha" &&
                  "Defina o objetivo da exploração e acompanhe a coordenação do enxame em tempo real."}
                {activeScreen === "jardins" &&
                  "Ambiente de sandbox onde cada flor é uma etapa descoberta na conversa e cada abelha atua em uma frente diferente."}
                {activeScreen === "colmeia" &&
                  "Todos os passos e respostas registrados pelas abelhas no jardim da sandbox."}
                {activeScreen === "incubadora" &&
                  "Acompanhe o ritmo, a saúde e a função de cada abelha da colmeia."}
              </p>
            </div>
          </div>

          {/* ================================================================
              TELA 1: SALA DA RAINHA (TOTALMENTE NEUTRA E SUAVE)
              ================================================================ */}
          {activeScreen === "rainha" && (
            <div className="hf-home-grid">
              {/* COLUNA ESQUERDA: CRIAR MISSÃO */}
              <section className="hf-composer-card" aria-label="Nova Missão">
                <div className="hf-card-section-header">
                  <span className="hf-section-title">Nova missão para o enxame</span>
                  <span className="hf-section-sub">Simples e direto</span>
                </div>

                <div className="hf-field-group">
                  <label className="hf-field-label" htmlFor="target-input">
                    Qual atendimento vamos explorar?
                  </label>
                  <input
                    id="target-input"
                    type="text"
                    className="hf-clean-input"
                    value={targetName}
                    onChange={(e) => setTargetName(e.target.value)}
                    placeholder="Digite o canal ou número no WhatsApp (ou use a Sandbox)"
                  />
                </div>

                <div className="hf-prompt-well" style={{ minHeight: 205 }}>
                  <textarea
                    className="hf-prompt-textarea"
                    style={{ minHeight: 132 }}
                    value={missionGoal}
                    onChange={(e) => setMissionGoal(e.target.value)}
                    placeholder="Descreva em palavras simples o que as abelhas devem descobrir..."
                  />

                  <div className="hf-prompt-chips">
                    <div className="hf-chips-left">
                      <button
                        type="button"
                        className="hf-chip"
                        onClick={() =>
                          setMissionGoal(
                            "Perguntar quais são as etapas até finalizar uma compra e verificar se o atendimento lembra dos itens no carrinho."
                          )
                        }
                      >
                        Etapas de compra
                      </button>
                      <button
                        type="button"
                        className="hf-chip"
                        onClick={() =>
                          setMissionGoal(
                            "Conferir regras de cupom de desconto, valor mínimo e condições de uso no fechamento."
                          )
                        }
                      >
                        Cupons e descontos
                      </button>
                      <button
                        type="button"
                        className="hf-chip"
                        onClick={() =>
                          setMissionGoal(
                            "Testar opções de retirada em loja física, acompanhamento de pedido, nota fiscal e políticas de troca."
                          )
                        }
                      >
                        Entrega e pós-venda
                      </button>
                    </div>
                  </div>
                </div>

                <div className="hf-seq-strip">
                  <div className="hf-seq-head">
                    <span className="hf-seq-title">Quantas abelhas enviar?</span>
                    <span className="hf-seq-count">Poucas abelhas duram mais</span>
                  </div>

                  <div className="hf-squad-row">
                    {([3, 5, 8] as const).map((num) => (
                      <button
                        key={num}
                        type="button"
                        className={`hf-seq-tile ${beeCount === num ? "is-filled" : ""}`}
                        onClick={() => setBeeCount(num)}
                      >
                        <strong>{num} abelhas</strong>
                        <span style={{ fontSize: 11, opacity: 0.75 }}>
                          {num === 3 && "Super discreto"}
                          {num === 5 && "Recomendado"}
                          {num === 8 && "Mais rápido"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className="hf-cta-btn"
                  disabled={sending}
                  onClick={() => void handleLaunchBees()}
                >
                  {sending
                    ? "Acordando as abelhas..."
                    : "Enviar abelhas para o jardim"}
                </button>

                <div className="hf-resting-framey" aria-hidden="true">
                  <QueenBeeGlyph size={48} />
                </div>
              </section>

              {/* COLUNA DIREITA: PALCO DA RAINHA + COMO O ENXAME ATUA */}
              <div className="hf-right-col">
                <ComputerUseBanner
                  activeScoutsCount={4}
                  mappedCount={5}
                  onPrimaryClick={() => navigateToScreen("jardins")}
                />

                <section className="hf-gallery-shell" aria-label="Coordenação da Colmeia">
                  <div className="hf-gallery-head-simple">
                    <h3 className="hf-gallery-title-simple">
                      Como a Rainha coordena as abelhas
                    </h3>
                    <span className="hf-gallery-sub-simple">
                      Exploração dividida e natural sem sobrecarregar o canal
                    </span>
                  </div>

                  <div className="hf-gallery-grid">
                    <div className="hf-summary-card">
                      <div className="hf-summary-card-head">
                        <BotanicalFlowerGlyph size={24} variant="search" mapped />
                        <div>
                          <div className="hf-summary-card-title">
                            Cada abelha cuida de uma etapa
                          </div>
                          <div className="hf-summary-card-sub">
                            Zero repetição de perguntas
                          </div>
                        </div>
                      </div>
                      <p className="hf-summary-card-body">
                        Enquanto uma abelha conversa sobre busca de produtos, outra
                        verifica descontos no carrinho ou prazos de entrega, mantendo
                        o diálogo sempre fluido e humano.
                      </p>
                    </div>

                    <div className="hf-summary-card">
                      <div className="hf-summary-card-head">
                        <HoneycombHiveGlyph size={24} />
                        <div>
                          <div className="hf-summary-card-title">
                            Memória compartilhada na Colmeia
                          </div>
                          <div className="hf-summary-card-sub">
                            Aprendizado em tempo real
                          </div>
                        </div>
                      </div>
                      <p className="hf-summary-card-body">
                        Quando uma abelha descobre uma regra ou etapa no jardim da
                        sandbox, ela retorna à Colmeia e compartilha o caminho com
                        todo o enxame.
                      </p>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ================================================================
              TELA 2: JARDIM DA SANDBOX (AMBIENTE ONDE RODA O CASO MAGALU)
              ================================================================ */}
          {activeScreen === "jardins" && (
            <section className="hf-gallery-shell">
              <div className="hf-gallery-tabs">
                <button
                  type="button"
                  className={`hf-gallery-tab ${gardenType === "missao" ? "is-active" : ""}`}
                  onClick={() => setGardenType("missao")}
                >
                  <BotanicalFlowerGlyph size={16} variant="search" mapped />
                  <span>Jardim em Missão</span>
                </button>
                <button
                  type="button"
                  className={`hf-gallery-tab ${gardenType === "treino" ? "is-active" : ""}`}
                  onClick={() => setGardenType("treino")}
                >
                  <HoneycombHiveGlyph size={16} />
                  <span>Jardim de Aquecimento (Conversa entre abelhas)</span>
                </button>
              </div>

              <div className="hf-garden-canvas">
                {/* Trilhas suaves ligando a Colmeia às flores descobertas */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    pointerEvents: "none",
                  }}
                >
                  <path
                    d="M 13 50 Q 24 30 36 25 T 64 21 T 84 44 M 13 50 Q 28 66 45 73 T 77 75"
                    stroke="rgba(0, 122, 83, 0.16)"
                    strokeWidth="0.4"
                    strokeDasharray="1.2 1.2"
                    fill="none"
                  />
                </svg>

                {/* COLMEIA (Lado Esquerdo — Ícone SVG próprio sem emoji) */}
                <div className="hf-hive-home-node">
                  <HoneycombHiveGlyph size={30} />
                  <div>
                    <div className="hf-hive-home-title">Colmeia</div>
                    <div className="hf-hive-home-sub">Base da Rainha</div>
                  </div>
                </div>

                {/* FLORES = ETAPAS OPERACIONAIS DESCOBERTAS NO JARDIM DA SANDBOX */}
                {GARDEN_FLOWERS.map((fl) => (
                  <button
                    key={fl.id}
                    type="button"
                    className={`hf-flower-node ${
                      fl.status === "descoberto" ? "is-mapped" : ""
                    }`}
                    style={{ left: `${fl.x}%`, top: `${fl.y}%` }}
                    onClick={() => {
                      const beeOnFlower = COLONY_BEES.find(
                        (b) => b.flowerId === fl.id
                      );
                      if (beeOnFlower) setSelectedBeeId(beeOnFlower.id);
                    }}
                  >
                    <BotanicalFlowerGlyph
                      size={24}
                      variant={fl.variant}
                      mapped={fl.status === "descoberto"}
                    />
                    <div style={{ textAlign: "left" }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5 }}>
                        {gardenType === "missao"
                          ? fl.name
                          : `Roda de conversa ${fl.stepNumber}`}
                      </div>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: "var(--ink2)",
                          fontWeight: 400,
                        }}
                      >
                        {gardenType === "missao"
                          ? fl.subtitle
                          : "Troca natural de mensagens e áudios entre abelhas"}
                      </div>
                    </div>
                  </button>
                ))}

                {/* ABELHAS SCOUTS — CADA UMA ATUANDO EM UMA ETAPA DIFERENTE */}
                {COLONY_BEES.slice(0, beeCount).map((bee) => {
                  const pos = computeBeeGardenPosition(bee, gardenClock);
                  const isSelected = bee.id === selectedBee.id;
                  return (
                    <button
                      key={bee.id}
                      type="button"
                      className={`hf-scout-actor ${isSelected ? "is-selected" : ""}`}
                      style={{
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        transform: `translate(-22px, -22px) rotate(${pos.leanDeg}deg)`,
                      }}
                      onClick={() => setSelectedBeeId(bee.id)}
                    >
                      <ScoutBeeGlyph
                        size={44}
                        mood={pos.mood}
                        carryingPollen={pos.carryingPollen}
                      />
                      <span className="hf-scout-tag">
                        <strong>{bee.name}</strong> ·{" "}
                        {gardenType === "missao"
                          ? bee.activity
                          : "Conversando com outra abelha"}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* BARRA DE INSPEÇÃO OPERACIONAL DA ABELHA SELECIONADA NO JARDIM */}
              <div className="hf-bee-story-bar">
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <ScoutBeeGlyph
                    size={42}
                    mood={
                      selectedBee.behavior === "resting_hive" ? "sleepy" : "focused"
                    }
                    carryingPollen={selectedBee.behavior === "returning_pollen"}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                      Abelha {selectedBee.name} ({selectedBee.role}) —{" "}
                      {selectedBee.activity}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--ink2)", marginTop: 2 }}>
                      {selectedBee.lastMessage}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--accent-ink)",
                        marginTop: 4,
                        fontWeight: 500,
                      }}
                    >
                      Resposta capturada em {selectedFlower.name}:{" "}
                      {selectedFlower.magaluQuote}
                    </div>
                  </div>
                </div>
                <span className="hf-bee-health-pill">{selectedBee.healthLabel}</span>
              </div>
            </section>
          )}

          {/* ================================================================
              TELA 3: MAPA DA JORNADA (ETAPAS DESCOBERTAS NO JARDIM)
              ================================================================ */}
          {activeScreen === "colmeia" && (
            <section className="hf-gallery-shell">
              <div className="hf-gallery-head-simple">
                <h3 className="hf-gallery-title-simple">
                  Etapas descobertas no Jardim da Sandbox
                </h3>
                <span className="hf-gallery-sub-simple">
                  Cada flor visitada no jardim vira um passo conhecido pela colmeia
                </span>
              </div>

              <div className="hf-gallery-grid">
                {GARDEN_FLOWERS.map((fl) => (
                  <div key={fl.id} className="hf-discovery-card">
                    <div className="hf-discovery-top">
                      <BotanicalFlowerGlyph
                        size={26}
                        variant={fl.variant}
                        mapped={fl.status === "descoberto"}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{fl.name}</div>
                        <div style={{ fontSize: 12, color: "var(--ink2)" }}>
                          {fl.subtitle}
                        </div>
                      </div>
                      <span
                        className={`hf-status-tag ${
                          fl.status === "descoberto" ? "is-done" : ""
                        }`}
                      >
                        {fl.status === "descoberto"
                          ? "Etapa validada"
                          : "Em verificação"}
                      </span>
                    </div>
                    <p className="hf-discovery-text">{fl.summary}</p>
                    <blockquote className="hf-magalu-quote">
                      {fl.magaluQuote}
                    </blockquote>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ================================================================
              TELA 4: SUAS ABELHAS (INCUBADORA E SAÚDE DO ENXAME)
              ================================================================ */}
          {activeScreen === "incubadora" && (
            <section className="hf-gallery-shell">
              <div className="hf-gallery-head-simple">
                <h3 className="hf-gallery-title-simple">
                  Esquadrão de Abelhas da Colmeia
                </h3>
                <span className="hf-gallery-sub-simple">
                  Poucas abelhas bem cuidadas dividem as etapas sem repetir perguntas
                </span>
              </div>

              <div
                className="hf-gallery-grid"
                style={{
                  gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
                }}
              >
                {COLONY_BEES.map((bee) => (
                  <div key={bee.id} className="hf-discovery-card">
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <ScoutBeeGlyph
                        size={44}
                        mood={bee.behavior === "resting_hive" ? "sleepy" : "focused"}
                        carryingPollen={bee.behavior === "returning_pollen"}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15.5 }}>{bee.name}</div>
                        <div style={{ fontSize: 12, color: "var(--ink2)" }}>
                          {bee.role} · Ativa há {bee.daysAlive} dias
                        </div>
                      </div>
                    </div>
                    <p className="hf-discovery-text" style={{ marginTop: 8 }}>
                      <strong>Atividade atual:</strong> {bee.activity}
                    </p>
                    <p className="hf-discovery-text">{bee.lastMessage}</p>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: "var(--accent-ink)",
                        fontWeight: 600,
                        marginTop: 4,
                      }}
                    >
                      {bee.healthLabel}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
