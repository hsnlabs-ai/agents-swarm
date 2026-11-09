import React, { useEffect, useRef, useState } from "react";
import type { RoomId, ScoutState } from "../../types/hive";

export type ProposalId = "star-office" | "ai-town" | "pixel-agents";
export type HumanJitterPhase = "reading" | "thinking" | "composing" | "idle";

interface PreviewBeeAgent {
  id: string;
  name: string;
  role: string;
  state: ScoutState;
  room: RoomId;
  jitter: HumanJitterPhase;
  jitterMsLeft: number;
  maturity: number;
  heat: number;
  targetFlowerIdx: number;
  carryingPollen: boolean;
  statusLine: string;
  quoteSample: string;
  phaseOffset: number;
}

interface ChamberZone {
  id: RoomId | "QUARANTINE_BAY";
  title: string;
  subtitle: string;
  badge: string;
  x: number;
  y: number;
  w: number;
  h: number;
  accent: string;
  bgTint: string;
}

const INITIAL_PREVIEW_BEES: PreviewBeeAgent[] = [
  {
    id: "scout-001",
    name: "Scout-001",
    role: "Exploradora de Catálogo",
    state: "ACTIVE_EXTERNAL",
    room: "EXTERNAL_GARDEN",
    jitter: "reading",
    jitterMsLeft: 1850,
    maturity: 0.96,
    heat: 0.22,
    targetFlowerIdx: 0,
    carryingPollen: false,
    statusLine: "1. Escolha dos Produtos · Lendo resposta sobre itens na sacola",
    quoteSample:
      "“Como você já tem itens na sacola, quer continuar de onde parou ou prefere buscar algo novo hoje?”",
    phaseOffset: 0.2,
  },
  {
    id: "scout-002",
    name: "Scout-002",
    role: "Especialista em Sacola",
    state: "ACTIVE_EXTERNAL",
    room: "EXTERNAL_GARDEN",
    jitter: "composing",
    jitterMsLeft: 2400,
    maturity: 0.94,
    heat: 0.28,
    targetFlowerIdx: 1,
    carryingPollen: true,
    statusLine: "2. Revisão da Sacola · Trazendo regra promocional para a Rainha",
    quoteSample:
      "“Quando você for finalizar a compra, o canal confere se o cupom promocional está disponível!”",
    phaseOffset: 1.7,
  },
  {
    id: "scout-003",
    name: "Scout-003",
    role: "Verificadora de Conta",
    state: "ACTIVE_EXTERNAL",
    room: "EXTERNAL_GARDEN",
    jitter: "thinking",
    jitterMsLeft: 2100,
    maturity: 0.91,
    heat: 0.19,
    targetFlowerIdx: 2,
    carryingPollen: false,
    statusLine: "3. Identificação · Pensando na resposta de login seguro",
    quoteSample:
      "“Se você ainda não estiver logado, o sistema pedirá seus dados para garantir a segurança da conta.”",
    phaseOffset: 3.1,
  },
  {
    id: "scout-004",
    name: "Scout-004",
    role: "Avaliadora de Entrega",
    state: "ACTIVE_EXTERNAL",
    room: "EXTERNAL_GARDEN",
    jitter: "reading",
    jitterMsLeft: 1600,
    maturity: 0.89,
    heat: 0.31,
    targetFlowerIdx: 3,
    carryingPollen: true,
    statusLine: "4. Entrega e Pagamento · Conferindo retirada em loja física",
    quoteSample:
      "“Você escolhe o endereço de entrega (ou retirar em loja, se disponível) e a forma de pagamento.”",
    phaseOffset: 4.4,
  },
  {
    id: "scout-006",
    name: "Scout-006",
    role: "Abelha em Aquecimento P2P",
    state: "SANDBOX_MATURING",
    room: "SANDBOX_GARDEN",
    jitter: "composing",
    jitterMsLeft: 2900,
    maturity: 0.62,
    heat: 0.14,
    targetFlowerIdx: 0,
    carryingPollen: false,
    statusLine: "Jardim da Sandbox · Trocando áudio e texto natural com a Scout-009",
    quoteSample:
      "Conversa orgânica entre abelhas para maturar ritmo humano antes de ir a campo.",
    phaseOffset: 2.3,
  },
  {
    id: "scout-009",
    name: "Scout-009",
    role: "Abelha em Aquecimento P2P",
    state: "SANDBOX_MATURING",
    room: "SANDBOX_GARDEN",
    jitter: "reading",
    jitterMsLeft: 1950,
    maturity: 0.68,
    heat: 0.12,
    targetFlowerIdx: 1,
    carryingPollen: true,
    statusLine: "Jardim da Sandbox · Ouvindo áudio e mantendo cadência humana",
    quoteSample:
      "Construindo histórico natural de conversação nos canteiros internos da colmeia.",
    phaseOffset: 5.0,
  },
  {
    id: "scout-005",
    name: "Scout-005",
    role: "Pronta para Decolar",
    state: "STANDBY_READY",
    room: "STANDBY_CHAMBER",
    jitter: "idle",
    jitterMsLeft: 0,
    maturity: 0.88,
    heat: 0.08,
    targetFlowerIdx: 4,
    carryingPollen: false,
    statusLine: "Câmara de Prontidão · Aguardando chamado da Rainha para a Etapa 5",
    quoteSample:
      "Aquecimento concluído (88% maturidade). Pronta para substituir qualquer abelha em campo.",
    phaseOffset: 0.9,
  },
  {
    id: "scout-007",
    name: "Scout-007",
    role: "Recém-Nascida no Casulo",
    state: "INCUBATING",
    room: "INCUBATOR_CHAMBER",
    jitter: "idle",
    jitterMsLeft: 0,
    maturity: 0.18,
    heat: 0.05,
    targetFlowerIdx: 0,
    carryingPollen: false,
    statusLine: "Incubadora · Desenvolvendo identidade e preparando primeiro voo",
    quoteSample:
      "Em alvéolo aquecido de cera antes de iniciar o ciclo no Jardim de Aquecimento.",
    phaseOffset: 2.8,
  },
  {
    id: "scout-008",
    name: "Scout-008",
    role: "Pós-Venda e Pedidos",
    state: "QUARANTINED",
    room: "INCUBATOR_CHAMBER",
    jitter: "idle",
    jitterMsLeft: 0,
    maturity: 0.95,
    heat: 0.74,
    targetFlowerIdx: 4,
    carryingPollen: false,
    statusLine: "Ala de Pausa · Descansando após mapear Confirmação e Rastreio",
    quoteSample:
      "“Após concluir o pagamento, você recebe a confirmação do pedido e acompanha o status por aqui.”",
    phaseOffset: 3.9,
  },
];

const EXTERNAL_FLOWERS = [
  { step: 1, label: "1. Escolha", sub: "Busca e sacola", status: "MAPPED" },
  { step: 2, label: "2. Sacola", sub: "Regras de cupom", status: "SATURATED" },
  { step: 3, label: "3. Conta", sub: "Login seguro", status: "MAPPED" },
  { step: 4, label: "4. Entrega", sub: "Endereço ou loja", status: "MAPPED" },
  { step: 5, label: "5. Pedido", sub: "Rastreio e nota", status: "UNEXPLORED" },
];

/**
 * Desenha um sprite de abelha em Pixel Art autêntico (grade 12x10 pixels escalada)
 * sem qualquer dependência externa ou emoji.
 */
function drawPixelBeeSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  opts: {
    scale?: number;
    isQueen?: boolean;
    state: ScoutState | "QUEEN";
    jitter: HumanJitterPhase;
    wingFrame: number;
    carryingPollen?: boolean;
    facingLeft?: boolean;
    selected?: boolean;
  }
) {
  const s = opts.scale ?? 3;
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));

  // Halo de seleção ou de estado
  if (opts.selected) {
    ctx.fillStyle = "rgba(0, 122, 83, 0.16)";
    ctx.beginPath();
    ctx.arc(0, 0, s * 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#007a53";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Se estiver INCUBATING, desenha o casulo hexagonal de cera translúcido
  if (opts.state === "INCUBATING") {
    ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(ang) * (s * 6.2);
      const hy = Math.sin(ang) * (s * 6.2);
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Se estiver QUARANTINED, desenha cúpula âmbar-terracota de resfriamento
  if (opts.state === "QUARANTINED") {
    ctx.fillStyle = "rgba(200, 75, 49, 0.14)";
    ctx.strokeStyle = "#c84b31";
    ctx.setLineDash([3, 2]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, s * 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (opts.facingLeft) {
    ctx.scale(-1, 1);
  }

  // Sombra pixelada no chão
  ctx.fillStyle = "rgba(29, 28, 27, 0.14)";
  ctx.fillRect(-4 * s, 5 * s, 8 * s, 1.5 * s);

  // Asas em Pixel Art (alternam posição conforme wingFrame)
  const wingLift = opts.wingFrame % 2 === 0 ? -1 * s : 0;
  ctx.fillStyle =
    opts.state === "QUARANTINED"
      ? "rgba(220, 210, 200, 0.75)"
      : "rgba(255, 255, 255, 0.92)";
  ctx.fillRect(-3 * s, -5 * s + wingLift, 3 * s, 3 * s);
  ctx.fillRect(0.5 * s, -4.5 * s + wingLift, 2.5 * s, 2.5 * s);
  ctx.strokeStyle = "#1d1c1b";
  ctx.lineWidth = 1;
  ctx.strokeRect(-3 * s, -5 * s + wingLift, 3 * s, 3 * s);

  // Coroa da Rainha (se isQueen)
  if (opts.isQueen) {
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(1 * s, -5 * s, 3 * s, 2 * s);
    ctx.fillRect(1 * s, -6 * s, 1 * s, 1 * s);
    ctx.fillRect(3 * s, -6 * s, 1 * s, 1 * s);
  }

  // Corpo pixelado da abelha (listras ouro/mel e carvão)
  const bodyGold =
    opts.state === "QUARANTINED"
      ? "#e07a5f"
      : opts.state === "INCUBATING"
        ? "#fcd34d"
        : opts.isQueen
          ? "#f59e0b"
          : "#fbbf24";

  // Abdômen + Tórax + Cabeça em blocos de pixels
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(-5 * s, -2 * s, 10 * s, 5 * s);

  // Listras douradas
  ctx.fillStyle = bodyGold;
  ctx.fillRect(-4 * s, -1.5 * s, 2 * s, 4 * s);
  ctx.fillRect(-1 * s, -1.5 * s, 2 * s, 4 * s);
  ctx.fillRect(2 * s, -1.5 * s, 2.5 * s, 4 * s);

  // Olho pixelado + expressão
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(3 * s, -1 * s, 1.5 * s, 1.5 * s);
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(3.7 * s, -0.6 * s, 0.8 * s, 0.8 * s);

  // Óculos/Visor ciano se estiver em Human Jitter "reading"
  if (opts.jitter === "reading") {
    ctx.fillStyle = "#0ea5e9";
    ctx.fillRect(2.6 * s, -1.2 * s, 2.2 * s, 1.6 * s);
  }

  // Antenas
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(3.5 * s, -3 * s, 0.8 * s, 1.5 * s);
  ctx.fillRect(4.3 * s, -3.5 * s, 0.8 * s, 0.8 * s);

  // Bolsas de pólen nas patas (se carryingPollen)
  if (opts.carryingPollen) {
    ctx.fillStyle = "#10b981";
    ctx.fillRect(-2 * s, 2.5 * s, 2 * s, 2 * s);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(-1.5 * s, 3 * s, 1 * s, 1 * s);
  }

  ctx.restore();
}

/**
 * Desenha uma Flor Botânica em Pixel Art para o Jardim
 */
function drawPixelFlower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  status: string,
  label: string,
  sub: string,
  pulse: number
) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));

  const s = 3;
  const petalColor =
    status === "SATURATED"
      ? "#f59e0b"
      : status === "MAPPED"
        ? "#10b981"
        : "#a8a29e";

  // Caule e folhas pixeladas
  ctx.fillStyle = "#15803d";
  ctx.fillRect(-0.5 * s, 2 * s, 1 * s, 5 * s);
  ctx.fillRect(-2.5 * s, 4 * s, 2 * s, 1 * s);
  ctx.fillRect(0.5 * s, 3.5 * s, 2 * s, 1 * s);

  // Pétalas em cruz pixelada
  const scaleMod = status !== "UNEXPLORED" ? Math.sin(pulse * 2) * 0.6 : 0;
  ctx.fillStyle = petalColor;
  ctx.fillRect(-3 * s, -1.5 * s + scaleMod, 6 * s, 3 * s);
  ctx.fillRect(-1.5 * s, -3 * s + scaleMod, 3 * s, 6 * s);

  // Miolo dourado
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(-1 * s, -1 * s + scaleMod, 2 * s, 2 * s);
  ctx.strokeStyle = "#1d1c1b";
  ctx.lineWidth = 1;
  ctx.strokeRect(-1 * s, -1 * s + scaleMod, 2 * s, 2 * s);

  // Placa da flor
  ctx.font = "700 11px 'TT Norms Pro', sans-serif";
  const textW = Math.max(ctx.measureText(label).width, 78) + 14;
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.strokeStyle =
    status === "SATURATED"
      ? "rgba(245, 158, 11, 0.55)"
      : status === "MAPPED"
        ? "rgba(16, 185, 129, 0.55)"
        : "rgba(29, 28, 27, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-textW / 2, 22, textW, 30, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1d1c1b";
  ctx.textAlign = "center";
  ctx.fillText(label, 0, 35);
  ctx.font = "400 9.5px 'TT Norms Pro', sans-serif";
  ctx.fillStyle = "#62605d";
  ctx.fillText(sub, 0, 47);

  ctx.restore();
}

/**
 * Desenha o Balão Pixel Art de Human Jitter (reading, thinking, composing)
 * acima da abelha ativa.
 */
function drawHumanJitterBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  beeName: string,
  jitter: HumanJitterPhase,
  state: ScoutState,
  tick: number
) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy - 28));

  let tag = "";
  let dotColor = "#007a53";

  if (state === "QUARANTINED") {
    tag = `${beeName} · PAUSA TÉRMICA`;
    dotColor = "#c84b31";
  } else if (state === "INCUBATING") {
    tag = `${beeName} · CASULO`;
    dotColor = "#d97706";
  } else if (state === "STANDBY_READY") {
    tag = `${beeName} · PRONTA`;
    dotColor = "#007a53";
  } else if (jitter === "reading") {
    tag = `${beeName} · LENDO`;
    dotColor = "#0284c7";
  } else if (jitter === "thinking") {
    const dots = ".".repeat((Math.floor(tick * 3) % 3) + 1);
    tag = `${beeName} · PENSANDO${dots}`;
    dotColor = "#d97706";
  } else if (jitter === "composing") {
    const cursor = Math.floor(tick * 4) % 2 === 0 ? "▋" : "";
    tag = `${beeName} · DIGITANDO${cursor}`;
    dotColor = "#007a53";
  } else {
    tag = `${beeName}`;
  }

  ctx.font = "600 10px 'TT Norms Pro', sans-serif";
  const w = ctx.measureText(tag).width + 20;
  const h = 19;

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(29, 28, 27, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h, w, h, 5);
  ctx.fill();
  ctx.stroke();

  // Indicador pixelado colorido à esquerda
  ctx.fillStyle = dotColor;
  ctx.fillRect(-w / 2 + 6, -h + 6, 6, 6);

  ctx.fillStyle = "#1d1c1b";
  ctx.textAlign = "left";
  ctx.fillText(tag, -w / 2 + 15, -6);

  ctx.restore();
}

/**
 * Define o layout das Câmaras da Colmeia para cada uma das 3 Propostas Conceituais
 */
function getChamberLayout(
  proposal: ProposalId,
  W: number,
  H: number
): ChamberZone[] {
  if (proposal === "star-office") {
    // Proposta 1: Corte Transversal Arquitetônico (Star Office UI + SimAnt)
    return [
      {
        id: "QUEENS_ROOM",
        title: "SALA DA RAINHA",
        subtitle: "Orquestração e Decretos",
        badge: "QUEENS_ROOM",
        x: 20,
        y: 20,
        w: W * 0.26,
        h: H * 0.3,
        accent: "#d97706",
        bgTint: "rgba(245, 158, 11, 0.07)",
      },
      {
        id: "INSPECTOR_LAB",
        title: "LABORATÓRIO INSPECTOR",
        subtitle: "Análise de Rotas e Regras",
        badge: "INSPECTOR_LAB",
        x: 20 + W * 0.275,
        y: 20,
        w: W * 0.22,
        h: H * 0.3,
        accent: "#0284c7",
        bgTint: "rgba(2, 132, 199, 0.06)",
      },
      {
        id: "INCUBATOR_CHAMBER",
        title: "INCUBADORA & PAUSA TÉRMICA",
        subtitle: "Casulos (INCUBATING) + Resfriamento (QUARANTINED)",
        badge: "INCUBATOR_CHAMBER",
        x: 20,
        y: 20 + H * 0.33,
        w: W * 0.26,
        h: H * 0.61,
        accent: "#d97706",
        bgTint: "rgba(217, 119, 6, 0.06)",
      },
      {
        id: "STANDBY_CHAMBER",
        title: "FAVO DE PRONTIDÃO",
        subtitle: "Abelhas Prontas (STANDBY_READY)",
        badge: "STANDBY_CHAMBER",
        x: 20 + W * 0.275,
        y: 20 + H * 0.33,
        w: W * 0.22,
        h: H * 0.61,
        accent: "#007a53",
        bgTint: "rgba(0, 122, 83, 0.06)",
      },
      {
        id: "SANDBOX_GARDEN",
        title: "JARDIM DE AQUECIMENTO (SANDBOX)",
        subtitle: "Conversa entre abelhas (SANDBOX_MATURING)",
        badge: "SANDBOX_GARDEN",
        x: 20 + W * 0.515,
        y: 20,
        w: W * 0.455,
        h: H * 0.36,
        accent: "#10b981",
        bgTint: "rgba(16, 185, 129, 0.07)",
      },
      {
        id: "EXTERNAL_GARDEN",
        title: "JARDIM EM MISSÃO (CAMPO)",
        subtitle: "Exploração nas 5 Etapas da Conversa (ACTIVE_EXTERNAL)",
        badge: "EXTERNAL_GARDEN",
        x: 20 + W * 0.515,
        y: 20 + H * 0.39,
        w: W * 0.455,
        h: H * 0.55,
        accent: "#007a53",
        bgTint: "rgba(0, 122, 83, 0.09)",
      },
    ];
  }

  if (proposal === "ai-town") {
    // Proposta 2: Vila Botânica Top-Down (AI Town Tilemap)
    return [
      {
        id: "INCUBATOR_CHAMBER",
        title: "BERÇÁRIO NORTE & ALA DE PAUSA",
        subtitle: "INCUBATING + QUARANTINED",
        badge: "INCUBATOR",
        x: 22,
        y: 20,
        w: W * 0.28,
        h: H * 0.43,
        accent: "#d97706",
        bgTint: "rgba(245, 158, 11, 0.08)",
      },
      {
        id: "SANDBOX_GARDEN",
        title: "PRADO DE AQUECIMENTO P2P",
        subtitle: "Roda de conversa entre abelhas (SANDBOX_MATURING)",
        badge: "SANDBOX_GARDEN",
        x: 22,
        y: 20 + H * 0.47,
        w: W * 0.28,
        h: H * 0.47,
        accent: "#10b981",
        bgTint: "rgba(16, 185, 129, 0.08)",
      },
      {
        id: "QUEENS_ROOM",
        title: "PRAÇA CENTRAL DA RAINHA",
        subtitle: "Coração da Vila · Coordenação",
        badge: "QUEENS_ROOM",
        x: 22 + W * 0.305,
        y: 20,
        w: W * 0.24,
        h: H * 0.32,
        accent: "#d97706",
        bgTint: "rgba(245, 158, 11, 0.09)",
      },
      {
        id: "INSPECTOR_LAB",
        title: "TORRE DO INSPECTOR",
        subtitle: "Mapa vivo das descobertas",
        badge: "INSPECTOR_LAB",
        x: 22 + W * 0.305,
        y: 20 + H * 0.35,
        w: W * 0.24,
        h: H * 0.27,
        accent: "#0284c7",
        bgTint: "rgba(2, 132, 199, 0.07)",
      },
      {
        id: "STANDBY_CHAMBER",
        title: "PORTÃO DE PARTIDA",
        subtitle: "Abelhas prontas para voar (STANDBY_READY)",
        badge: "STANDBY_CHAMBER",
        x: 22 + W * 0.305,
        y: 20 + H * 0.65,
        w: W * 0.24,
        h: H * 0.29,
        accent: "#007a53",
        bgTint: "rgba(0, 122, 83, 0.07)",
      },
      {
        id: "EXTERNAL_GARDEN",
        title: "VALE DAS 5 FLORES (JARDIM EM MISSÃO)",
        subtitle: "Trilhas vivas de exploração em campo (ACTIVE_EXTERNAL)",
        badge: "EXTERNAL_GARDEN",
        x: 22 + W * 0.57,
        y: 20,
        w: W * 0.4,
        h: H * 0.94,
        accent: "#007a53",
        bgTint: "rgba(0, 122, 83, 0.1)",
      },
    ];
  }

  // Proposta 3: Estúdios Isométricos Pixel Agents (VS Code Pixel Agents)
  return [
    {
      id: "QUEENS_ROOM",
      title: "ESTAÇÃO REAL 01 · RAINHA",
      subtitle: "Bancada de Comando do Enxame",
      badge: "QUEENS_ROOM",
      x: 22,
      y: 20,
      w: W * 0.3,
      h: H * 0.29,
      accent: "#d97706",
      bgTint: "rgba(245, 158, 11, 0.08)",
    },
    {
      id: "INCUBATOR_CHAMBER",
      title: "ESTAÇÃO 02 · INCUBADORA & PAUSA",
      subtitle: "Slots de Casulo + Resfriamento",
      badge: "INCUBATOR",
      x: 22,
      y: 20 + H * 0.32,
      w: W * 0.3,
      h: H * 0.31,
      accent: "#c84b31",
      bgTint: "rgba(200, 75, 49, 0.06)",
    },
    {
      id: "STANDBY_CHAMBER",
      title: "ESTAÇÃO 03 · HANGAR STANDBY",
      subtitle: "Slots de Prontidão Imediata",
      badge: "STANDBY",
      x: 22,
      y: 20 + H * 0.66,
      w: W * 0.3,
      h: H * 0.28,
      accent: "#007a53",
      bgTint: "rgba(0, 122, 83, 0.07)",
    },
    {
      id: "SANDBOX_GARDEN",
      title: "ESTAÇÃO 04 · BANCADA SANDBOX P2P",
      subtitle: "Pares conversando com Human Jitter visível",
      badge: "SANDBOX_GARDEN",
      x: 22 + W * 0.325,
      y: 20,
      w: W * 0.31,
      h: H * 0.45,
      accent: "#10b981",
      bgTint: "rgba(16, 185, 129, 0.07)",
    },
    {
      id: "INSPECTOR_LAB",
      title: "ESTAÇÃO 05 · INSPECTOR DE JORNADA",
      subtitle: "Consolidação das etapas mapeadas",
      badge: "INSPECTOR_LAB",
      x: 22 + W * 0.325,
      y: 20 + H * 0.48,
      w: W * 0.31,
      h: H * 0.46,
      accent: "#0284c7",
      bgTint: "rgba(2, 132, 199, 0.07)",
    },
    {
      id: "EXTERNAL_GARDEN",
      title: "ESTAÇÃO 06 · CAMPO DE EXPLORAÇÃO",
      subtitle: "Slots das 5 Etapas + Coleta de Pólen",
      badge: "EXTERNAL_GARDEN",
      x: 22 + W * 0.66,
      y: 20,
      w: W * 0.31,
      h: H * 0.94,
      accent: "#007a53",
      bgTint: "rgba(0, 122, 83, 0.09)",
    },
  ];
}

export const SpatialCanvasPreview: React.FC<{
  onBackToProduction?: () => void;
}> = ({ onBackToProduction }) => {
  const [proposal, setProposal] = useState<ProposalId>("star-office");
  const [bees, setBees] = useState<PreviewBeeAgent[]>(INITIAL_PREVIEW_BEES);
  const [selectedBeeId, setSelectedBeeId] = useState<string>("scout-bia");
  const [autoCycleJitter, setAutoCycleJitter] = useState<boolean>(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const beeHitboxesRef = useRef<
    Array<{ id: string; x: number; y: number; r: number }>
  >([]);

  const selectedBee =
    bees.find((b) => b.id === selectedBeeId) ?? bees[0];

  // Ciclo automático realista de Human Jitter (reading -> thinking -> composing)
  useEffect(() => {
    if (!autoCycleJitter) return;
    const timer = window.setInterval(() => {
      setBees((prev) =>
        prev.map((b) => {
          if (
            b.state !== "ACTIVE_EXTERNAL" &&
            b.state !== "SANDBOX_MATURING"
          ) {
            return { ...b, jitter: "idle" };
          }
          const order: HumanJitterPhase[] = [
            "reading",
            "thinking",
            "composing",
          ];
          const nextIdx = (order.indexOf(b.jitter) + 1) % order.length;
          return {
            ...b,
            jitter: order[nextIdx] ?? "reading",
          };
        })
      );
    }, 2800);
    return () => window.clearInterval(timer);
  }, [autoCycleJitter]);

  // Atualização manual de estado para testar o mapeamento no canvas
  const updateSelectedBeeState = (newState: ScoutState) => {
    const stateToRoom: Record<ScoutState, RoomId> = {
      INCUBATING: "INCUBATOR_CHAMBER",
      SANDBOX_MATURING: "SANDBOX_GARDEN",
      STANDBY_READY: "STANDBY_CHAMBER",
      ACTIVE_EXTERNAL: "EXTERNAL_GARDEN",
      QUARANTINED: "INCUBATOR_CHAMBER",
    };
    setBees((prev) =>
      prev.map((b) =>
        b.id === selectedBee.id
          ? {
              ...b,
              state: newState,
              room: stateToRoom[newState],
              heat: newState === "QUARANTINED" ? 0.78 : 0.2,
              jitter:
                newState === "ACTIVE_EXTERNAL" ||
                newState === "SANDBOX_MATURING"
                  ? "reading"
                  : "idle",
            }
          : b
      )
    );
  };

  const updateSelectedBeeJitter = (newJitter: HumanJitterPhase) => {
    setAutoCycleJitter(false);
    setBees((prev) =>
      prev.map((b) =>
        b.id === selectedBee.id ? { ...b, jitter: newJitter } : b
      )
    );
  };

  // Loop de renderização Canvas 2D nativo a 60fps
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();

    const render = (now: number) => {
      const tick = (now - start) / 1000;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(820, Math.floor(rect.width));
      const H = Math.max(510, Math.floor(rect.height));

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      // 1. Fundo Paper Quente (HyperFrames Surface)
      ctx.fillStyle = "#f2f0ed";
      ctx.fillRect(0, 0, W, H);

      // Grade pontilhada sutil de pixel-art (16px)
      ctx.fillStyle = "rgba(29, 28, 27, 0.065)";
      for (let gx = 12; gx < W; gx += 16) {
        for (let gy = 12; gy < H; gy += 16) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      const zones = getChamberLayout(proposal, W, H);
      const zoneMap = new Map<string, ChamberZone>();
      zones.forEach((z) => zoneMap.set(z.id, z));

      // 2. Trilhas e Túneis de Conexão entre as Câmaras
      const qZone = zoneMap.get("QUEENS_ROOM");
      const sbZone = zoneMap.get("SANDBOX_GARDEN");
      const stZone = zoneMap.get("STANDBY_CHAMBER");
      const exZone = zoneMap.get("EXTERNAL_GARDEN");
      const inZone = zoneMap.get("INCUBATOR_CHAMBER");
      const labZone = zoneMap.get("INSPECTOR_LAB");

      const drawPathBetween = (
        a?: ChamberZone,
        b?: ChamberZone,
        color = "rgba(0, 122, 83, 0.25)"
      ) => {
        if (!a || !b) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -tick * 18;
        ctx.beginPath();
        ctx.moveTo(a.x + a.w / 2, a.y + a.h / 2);
        ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
        ctx.stroke();
        ctx.restore();
      };

      drawPathBetween(inZone, sbZone, "rgba(217, 119, 6, 0.28)");
      drawPathBetween(sbZone, stZone, "rgba(16, 185, 129, 0.28)");
      drawPathBetween(stZone, exZone, "rgba(0, 122, 83, 0.34)");
      drawPathBetween(qZone, labZone, "rgba(2, 132, 199, 0.28)");
      drawPathBetween(exZone, labZone, "rgba(0, 122, 83, 0.25)");

      // 3. Desenhar cada Câmara
      zones.forEach((z) => {
        ctx.save();
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "rgba(29, 28, 27, 0.12)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(z.x, z.y, z.w, z.h, 14);
        ctx.fill();
        ctx.stroke();

        // Faixa interna suave
        ctx.fillStyle = z.bgTint;
        ctx.beginPath();
        ctx.roundRect(z.x + 4, z.y + 4, z.w - 8, z.h - 8, 10);
        ctx.fill();

        // Se for Proposta 3 (Isométrica Pixel Agents), desenha piso isométrico de favo no fundo da câmara
        if (proposal === "pixel-agents") {
          ctx.strokeStyle = "rgba(29, 28, 27, 0.05)";
          ctx.lineWidth = 1;
          for (let ix = z.x + 24; ix < z.x + z.w - 20; ix += 28) {
            for (let iy = z.y + 52; iy < z.y + z.h - 16; iy += 18) {
              ctx.beginPath();
              ctx.moveTo(ix, iy - 6);
              ctx.lineTo(ix + 12, iy);
              ctx.lineTo(ix, iy + 6);
              ctx.lineTo(ix - 12, iy);
              ctx.closePath();
              ctx.stroke();
            }
          }
        }

        // Cabeçalho da Câmara
        ctx.fillStyle = z.accent;
        ctx.fillRect(z.x + 14, z.y + 13, 7, 7);

        ctx.font = "700 11.5px 'TT Norms Pro', sans-serif";
        ctx.fillStyle = "#1d1c1b";
        ctx.textAlign = "left";
        ctx.fillText(z.title, z.x + 26, z.y + 20);

        ctx.font = "400 10.5px 'TT Norms Pro', sans-serif";
        ctx.fillStyle = "#62605d";
        ctx.fillText(z.subtitle, z.x + 14, z.y + 35);

        ctx.restore();
      });

      // 4. Desenhar a Abelha Rainha em QUEENS_ROOM e a Lupa Espectral em INSPECTOR_LAB
      if (qZone) {
        const qx = qZone.x + qZone.w * 0.5 + Math.sin(tick * 1.4) * 14;
        const qy = qZone.y + qZone.h * 0.62 + Math.cos(tick * 1.8) * 6;

        // Trono de Favo Dourado
        ctx.fillStyle = "rgba(245, 158, 11, 0.16)";
        ctx.beginPath();
        ctx.arc(qZone.x + qZone.w * 0.5, qZone.y + qZone.h * 0.64, 26, 0, Math.PI * 2);
        ctx.fill();

        drawPixelBeeSprite(ctx, qx, qy, {
          scale: 3.4,
          isQueen: true,
          state: "QUEEN",
          jitter: "thinking",
          wingFrame: Math.floor(tick * 10),
        });

        drawHumanJitterBubble(
          ctx,
          qx,
          qy,
          "Rainha",
          "thinking",
          "STANDBY_READY",
          tick
        );
      }

      if (labZone) {
        // Mini-grafo de descobertas no Inspector Lab
        const cx = labZone.x + labZone.w * 0.5;
        const cy = labZone.y + labZone.h * 0.64;
        ctx.strokeStyle = "rgba(2, 132, 199, 0.35)";
        ctx.lineWidth = 1.5;
        const pts = [
          { x: cx - 48, y: cy - 12, c: "#10b981", l: "E1" },
          { x: cx - 16, y: cy + 14, c: "#f59e0b", l: "E2" },
          { x: cx + 18, y: cy - 10, c: "#10b981", l: "E3" },
          { x: cx + 50, y: cy + 12, c: "#0284c7", l: "E4" },
        ];
        ctx.beginPath();
        pts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();

        pts.forEach((p) => {
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = p.c;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#1d1c1b";
          ctx.font = "700 9px 'TT Norms Pro', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(p.l, p.x, p.y + 3);
        });
      }

      // 5. Desenhar as 5 Flores no EXTERNAL_GARDEN
      const flowerCoords: Array<{ x: number; y: number }> = [];
      if (exZone) {
        const positions = [
          { rx: 0.25, ry: 0.28 },
          { rx: 0.74, ry: 0.26 },
          { rx: 0.5, ry: 0.53 },
          { rx: 0.26, ry: 0.78 },
          { rx: 0.75, ry: 0.78 },
        ];
        EXTERNAL_FLOWERS.forEach((fl, idx) => {
          const pos = positions[idx] ?? positions[0];
          const fx = exZone.x + exZone.w * pos.rx;
          const fy = exZone.y + 32 + (exZone.h - 48) * pos.ry;
          flowerCoords.push({ x: fx, y: fy });
          drawPixelFlower(ctx, fx, fy, fl.status, fl.label, fl.sub, tick + idx);
        });
      }

      // 6. Desenhar Canteiro de Conversa P2P no SANDBOX_GARDEN
      if (sbZone) {
        const sbx = sbZone.x + sbZone.w * 0.5;
        const sby = sbZone.y + sbZone.h * 0.63;
        ctx.strokeStyle = "rgba(16, 185, 129, 0.35)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(sbx, sby, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Ondas de conversa entre as abelhas em aquecimento
        const waveR = 10 + ((tick * 18) % 24);
        ctx.strokeStyle = "rgba(16, 185, 129, 0.28)";
        ctx.beginPath();
        ctx.arc(sbx, sby, waveR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 7. Desenhar todos os Scouts nas respectivas Câmaras e calcular Hitboxes
      const hitboxes: Array<{ id: string; x: number; y: number; r: number }> = [];

      bees.forEach((bee, idx) => {
        const z = zoneMap.get(bee.room) ?? exZone;
        if (!z) return;

        let bx = z.x + z.w * 0.5;
        let by = z.y + z.h * 0.58;
        let facingLeft = false;

        if (bee.state === "ACTIVE_EXTERNAL" && flowerCoords.length > 0) {
          const targetFl =
            flowerCoords[bee.targetFlowerIdx % flowerCoords.length] ??
            flowerCoords[0];
          if (bee.carryingPollen && stZone) {
            // Voando entre a flor e a entrada da Colmeia carregando descoberta
            const cycle = (Math.sin(tick * 1.4 + bee.phaseOffset) + 1) / 2;
            const hiveGateX = z.x + 28;
            const hiveGateY = z.y + z.h * 0.5;
            bx = targetFl.x * (1 - cycle * 0.55) + hiveGateX * (cycle * 0.55);
            by =
              targetFl.y * (1 - cycle * 0.55) +
              hiveGateY * (cycle * 0.55) -
              Math.sin(cycle * Math.PI) * 18;
            facingLeft = cycle > 0.2;
          } else {
            // Pairando ao redor da flor da etapa correspondente
            bx =
              targetFl.x +
              Math.cos(tick * 1.7 + bee.phaseOffset) * 24;
            by =
              targetFl.y -
              14 +
              Math.sin(tick * 2.3 + bee.phaseOffset) * 10;
            facingLeft = Math.sin(tick * 1.7 + bee.phaseOffset) > 0;
          }
        } else if (bee.state === "SANDBOX_MATURING") {
          const angle = tick * 1.1 + bee.phaseOffset;
          bx = z.x + z.w * 0.5 + Math.cos(angle) * 44;
          by = z.y + z.h * 0.63 + Math.sin(angle * 2) * 12;
          facingLeft = Math.cos(angle) > 0;
        } else if (bee.state === "STANDBY_READY") {
          bx = z.x + z.w * 0.5 + Math.sin(tick * 1.2 + idx) * 8;
          by = z.y + z.h * 0.62 + Math.cos(tick * 1.6 + idx) * 4;
        } else if (bee.state === "INCUBATING") {
          bx = z.x + z.w * 0.34;
          by = z.y + z.h * 0.56 + Math.sin(tick * 1.5) * 2;
        } else if (bee.state === "QUARANTINED") {
          bx = z.x + z.w * 0.68;
          by = z.y + z.h * 0.72;
        }

        const wingSpeed =
          bee.state === "INCUBATING" || bee.state === "QUARANTINED"
            ? 2
            : bee.jitter === "composing"
              ? 16
              : 9;

        drawPixelBeeSprite(ctx, bx, by, {
          scale: 2.9,
          state: bee.state,
          jitter: bee.jitter,
          wingFrame: Math.floor(tick * wingSpeed + idx),
          carryingPollen: bee.carryingPollen,
          facingLeft,
          selected: bee.id === selectedBee.id,
        });

        drawHumanJitterBubble(
          ctx,
          bx,
          by,
          bee.name,
          bee.jitter,
          bee.state,
          tick + bee.phaseOffset
        );

        hitboxes.push({ id: bee.id, x: bx, y: by, r: 26 });
      });

      beeHitboxesRef.current = hitboxes;
      ctx.restore();

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [proposal, bees, selectedBee.id]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    for (const hb of beeHitboxesRef.current) {
      if (Math.hypot(x - hb.x, y - hb.y) <= hb.r) {
        setSelectedBeeId(hb.id);
        return;
      }
    }
  };

  return (
    <div className="hf-app-window" data-chrome="paper">
      {/* BARRA DE TOPO DO MODO DE DESIGN */}
      <header
        style={{
          height: 42,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 18px",
          borderBottom: "1px solid var(--line)",
          background: "var(--card)",
          userSelect: "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink2)" }}>
            Modo Design · Protótipo Espacial Pixel Art (SpatialCanvasPreview)
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              fontSize: 12,
              fontWeight: 500,
              color: "var(--ink2)",
              background: "var(--paper)",
              padding: "4px 12px",
              borderRadius: 999,
              boxShadow: "inset 0 0 0 1px var(--line)",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                background: "var(--agent)",
                display: "inline-block",
              }}
            />
            9 agentes simulados · Canvas 2D 60fps
          </span>
          {onBackToProduction && (
            <button
              type="button"
              className="hf-chip"
              style={{
                background: "#1d1c1b",
                color: "#ffffff",
                fontWeight: 600,
                padding: "5px 12px",
              }}
              onClick={onBackToProduction}
            >
              Ver HiveWorkspace Atual (Intacto)
            </button>
          )}
        </div>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "310px 1fr",
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {/* COLUNA LATERAL DE CONTROLE DAS 3 PROPOSTAS + INSPEÇÃO DE ESTADOS */}
        <aside
          className="hf-sidebar"
          style={{
            width: "100%",
            overflowY: "auto",
            gap: 14,
            padding: "16px 14px",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: "var(--ink3)",
                marginBottom: 8,
              }}
            >
              1. Escolha a Proposta Visual
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <button
                type="button"
                className={`hf-sidebar-link ${proposal === "star-office" ? "is-active" : ""}`}
                onClick={() => setProposal("star-office")}
                style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}
              >
                <span style={{ fontWeight: 700, fontSize: 13 }}>
                  Proposta 1 · Corte da Colmeia
                </span>
                <span style={{ fontSize: 11, color: "var(--ink2)" }}>
                  Inspirado em Star Office UI + SimAnt (Câmaras à esq. e Jardins à dir.)
                </span>
              </button>

              <button
                type="button"
                className={`hf-sidebar-link ${proposal === "ai-town" ? "is-active" : ""}`}
                onClick={() => setProposal("ai-town")}
                style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}
              >
                <span style={{ fontWeight: 700, fontSize: 13 }}>
                  Proposta 2 · Vila Botânica 2D
                </span>
                <span style={{ fontSize: 11, color: "var(--ink2)" }}>
                  Inspirado em AI Town (Mapa top-down com praça da Rainha e trilhas)
                </span>
              </button>

              <button
                type="button"
                className={`hf-sidebar-link ${proposal === "pixel-agents" ? "is-active" : ""}`}
                onClick={() => setProposal("pixel-agents")}
                style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}
              >
                <span style={{ fontWeight: 700, fontSize: 13 }}>
                  Proposta 3 · Estações Pixel Agents
                </span>
                <span style={{ fontSize: 11, color: "var(--ink2)" }}>
                  Inspirado em Pixel Agents VS Code (Salas isométricas e bancadas)
                </span>
              </button>
            </div>
          </div>

          {/* SELETOR DE ABELHA E TESTE DE ESTADOS */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: 12,
              padding: 12,
              border: "1px solid var(--line)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: "var(--ink3)",
              }}
            >
              2. Inspecionar / Simular Estado
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {bees.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="hf-chip"
                  style={{
                    background:
                      b.id === selectedBee.id ? "#007a53" : "var(--bg-elev)",
                    color: b.id === selectedBee.id ? "#ffffff" : "var(--ink)",
                    fontWeight: 600,
                  }}
                  onClick={() => setSelectedBeeId(b.id)}
                >
                  {b.name}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 12, color: "var(--ink2)" }}>
              <strong>{selectedBee.name}</strong> ({selectedBee.role})
              <div style={{ marginTop: 3, fontSize: 11.5 }}>
                {selectedBee.statusLine}
              </div>
            </div>

            {/* Mapeamento de Estados para as Câmaras */}
            <div>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: "var(--ink2)",
                  marginBottom: 4,
                }}
              >
                Mudar Estado (Move para a Câmara):
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {(
                  [
                    "INCUBATING",
                    "SANDBOX_MATURING",
                    "STANDBY_READY",
                    "ACTIVE_EXTERNAL",
                    "QUARANTINED",
                  ] as ScoutState[]
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="hf-chip"
                    style={{
                      fontSize: 10,
                      padding: "4px 7px",
                      background:
                        selectedBee.state === st
                          ? "#1d1c1b"
                          : "rgba(29,28,27,0.06)",
                      color: selectedBee.state === st ? "#ffffff" : "#1d1c1b",
                    }}
                    onClick={() => updateSelectedBeeState(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Mapeamento de Human Jitter */}
            <div>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: "var(--ink2)",
                  marginBottom: 4,
                }}
              >
                Testar Micro-Estado (Human Jitter):
              </div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {(["reading", "thinking", "composing"] as HumanJitterPhase[]).map(
                  (jt) => (
                    <button
                      key={jt}
                      type="button"
                      className="hf-chip"
                      style={{
                        fontSize: 10.5,
                        padding: "4px 8px",
                        background:
                          selectedBee.jitter === jt
                            ? "#007a53"
                            : "rgba(29,28,27,0.06)",
                        color:
                          selectedBee.jitter === jt ? "#ffffff" : "#1d1c1b",
                      }}
                      onClick={() => updateSelectedBeeJitter(jt)}
                    >
                      {jt.toUpperCase()}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          {/* LEGENDA VISUAL DE ESTADOS */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: 12,
              padding: 12,
              border: "1px solid var(--line)",
              fontSize: 11.5,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <strong style={{ fontSize: 11, textTransform: "uppercase", color: "var(--ink3)" }}>
              Legenda Espacial dos Estados
            </strong>
            <div>
              <strong>INCUBATING:</strong> Casulo hexagonal âmbar na Incubadora.
            </div>
            <div>
              <strong>SANDBOX_MATURING:</strong> Voo em par no Jardim de Aquecimento.
            </div>
            <div>
              <strong>STANDBY_READY:</strong> Pousada no Favo de Prontidão.
            </div>
            <div>
              <strong>ACTIVE_EXTERNAL:</strong> Explorando as 5 Flores e trazendo pólen.
            </div>
            <div>
              <strong>QUARANTINED:</strong> Cúpula terracota de pausa térmica.
            </div>
          </div>
        </aside>

        {/* PALCO DO CANVAS 2D INTERATIVO */}
        <main
          style={{
            display: "flex",
            flexDirection: "column",
            padding: "16px 20px",
            gap: 12,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              flex: 1,
              minHeight: 510,
              borderRadius: 16,
              overflow: "hidden",
              border: "1px solid var(--line)",
              background: "#f2f0ed",
              position: "relative",
            }}
          >
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              style={{
                width: "100%",
                height: "100%",
                display: "block",
                cursor: "pointer",
              }}
            />
          </div>

          {/* BARRA INFERIOR DE TELEMETRIA DA ABELHA CLICADA NO CANVAS */}
          <div className="hf-bee-story-bar" style={{ marginTop: 0 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                Abelha {selectedBee.name} ({selectedBee.role}) · Estado:{" "}
                <span style={{ color: "#007a53" }}>{selectedBee.state}</span> ·
                Jitter:{" "}
                <span style={{ color: "#d97706" }}>
                  {selectedBee.jitter.toUpperCase()}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--ink2)", marginTop: 2 }}>
                {selectedBee.statusLine} — {selectedBee.quoteSample}
              </div>
            </div>
            <span className="hf-bee-health-pill">
              Maturidade {Math.round(selectedBee.maturity * 100)}% · Calor{" "}
              {selectedBee.heat.toFixed(2)}
            </span>
          </div>
        </main>
      </div>
    </div>
  );
};
