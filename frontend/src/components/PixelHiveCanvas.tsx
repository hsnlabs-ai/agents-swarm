import React, { useEffect, useRef } from "react";
import type { ScoutState } from "../types/hive";

export type HumanJitterPhase = "reading" | "thinking" | "composing" | "idle";

export interface FlowerChatTurn {
  from: "bee" | "channel";
  author: string;
  text: string;
  time: string;
}

export interface PixelGardenFlower {
  id: string;
  stepNumber: number;
  name: string;
  shortLabel: string;
  subtitle: string;
  variant: "search" | "bag" | "identity" | "delivery" | "support";
  x: number; // % 0-100
  y: number; // % 0-100
  status: "descoberto" | "sondando" | "explorando";
  summary: string;
  agentQuote: string;
  assignedScout?: string;
  promptSent?: string;
  rttMs?: number;
  verifiedAt?: string;
  validated?: boolean;
  resolutionState?: string;
  verifiedScouts?: string[];
  evidenceCount?: number;
  depthLevel?: number;
  lastStrategyArm?: string;
  lastBanditReward?: number;
  gateState?: string;
  triedArms?: string[];
  chatMessages?: FlowerChatTurn[];
}

export interface PixelBeeActor {
  id: string;
  name: string;
  role: string;
  activeTaskBadge?: string;
  activeTaskDetail?: string;
  activeFrontId?: string;
  handoffFromScout?: string | null;
  state: ScoutState;
  jitter: HumanJitterPhase;
  activity: string;
  lastMessage: string;
  daysAlive: number;
  healthLabel: string;
  flowerId: string;
  carryingPollen: boolean;
  phaseOffset: number;
}

/**
 * Desenha um sprite de abelha em Pixel Art autêntico (grade 12x10 pixels escalada)
 * com zero emojis, suportando coroa da Rainha, visor de leitura, bolsas de pólen,
 * casulo hexagonal (INCUBATING) e cúpula de pausa térmica (QUARANTINED).
 */
export function drawPixelBee(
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

  // Halo de seleção discreto
  if (opts.selected) {
    ctx.fillStyle = "rgba(255, 251, 235, 0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, s * 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Casulo hexagonal âmbar se INCUBATING
  if (opts.state === "INCUBATING") {
    ctx.fillStyle = "rgba(245, 158, 11, 0.25)";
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

  // Cúpula terracota tracejada se QUARANTINED
  if (opts.state === "QUARANTINED") {
    ctx.fillStyle = "rgba(200, 75, 49, 0.16)";
    ctx.strokeStyle = "#c84b31";
    ctx.setLineDash([3, 2]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, s * 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (opts.facingLeft) {
    ctx.scale(-1, 1);
  }

  // Sombra pixelada no solo
  ctx.fillStyle = "rgba(29, 28, 27, 0.22)";
  ctx.fillRect(-4 * s, 5.2 * s, 8 * s, 1.5 * s);

  // Asas pixeladas com batida suave
  const wingLift = opts.wingFrame % 2 === 0 ? -1.1 * s : 0;
  ctx.fillStyle =
    opts.state === "QUARANTINED"
      ? "rgba(225, 218, 210, 0.82)"
      : "rgba(255, 255, 255, 0.95)";
  ctx.fillRect(-3 * s, -5 * s + wingLift, 3 * s, 3 * s);
  ctx.fillRect(0.5 * s, -4.5 * s + wingLift, 2.5 * s, 2.5 * s);
  ctx.strokeStyle = "#1d1c1b";
  ctx.lineWidth = 1;
  ctx.strokeRect(-3 * s, -5 * s + wingLift, 3 * s, 3 * s);

  // Coroa real em Pixel Art para a Rainha
  if (opts.isQueen) {
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(0.5 * s, -5.2 * s, 3.6 * s, 2 * s);
    ctx.fillRect(0.5 * s, -6.4 * s, 1 * s, 1.2 * s);
    ctx.fillRect(1.8 * s, -6.8 * s, 1 * s, 1.6 * s);
    ctx.fillRect(3.1 * s, -6.4 * s, 1 * s, 1.2 * s);
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5 * s, -5.2 * s, 3.6 * s, 2 * s);
  }

  const bodyGold =
    opts.state === "QUARANTINED"
      ? "#e07a5f"
      : opts.state === "INCUBATING"
        ? "#fcd34d"
        : opts.isQueen
          ? "#f59e0b"
          : "#fbbf24";

  // Corpo de blocos pixelados
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(-5 * s, -2 * s, 10 * s, 5 * s);

  // Listras de mel
  ctx.fillStyle = bodyGold;
  ctx.fillRect(-4 * s, -1.5 * s, 2 * s, 4 * s);
  ctx.fillRect(-1 * s, -1.5 * s, 2 * s, 4 * s);
  ctx.fillRect(2 * s, -1.5 * s, 2.5 * s, 4 * s);

  // Olho pixelado
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(3 * s, -1 * s, 1.5 * s, 1.5 * s);
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(3.7 * s, -0.6 * s, 0.8 * s, 0.8 * s);

  // Visor ciano quando está em Human Jitter "reading"
  if (opts.jitter === "reading") {
    ctx.fillStyle = "rgba(14, 165, 233, 0.88)";
    ctx.fillRect(2.5 * s, -1.3 * s, 2.3 * s, 1.7 * s);
  }

  // Antenas
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(3.5 * s, -3 * s, 0.8 * s, 1.5 * s);
  ctx.fillRect(4.3 * s, -3.6 * s, 0.8 * s, 0.8 * s);

  // Pólen nas patas quando traz descoberta
  if (opts.carryingPollen) {
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(-2.2 * s, 2.6 * s, 2.4 * s, 2.2 * s);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(-1.6 * s, 3 * s, 1.2 * s, 1.2 * s);
  }

  ctx.restore();
}

/**
 * Desenha o gramado e trilhas de terra em Pixel Art inspirado em Stardew Valley
 */
function drawStardewMeadowBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  hiveX: number,
  hiveY: number,
  targetNodes: Array<{ x: number; y: number }>,
  tick: number
) {
  const tile = 16;

  // 1. Gramado base em blocos pixelados (tons quentes de primavera estilo Stardew)
  for (let gx = 0; gx < W; gx += tile) {
    for (let gy = 0; gy < H; gy += tile) {
      const hash = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
      const frac = hash - Math.floor(hash);
      if (frac < 0.36) {
        ctx.fillStyle = "#76b852";
      } else if (frac < 0.72) {
        ctx.fillStyle = "#6eat4b";
      } else {
        ctx.fillStyle = "#80c25c";
      }
      ctx.fillRect(gx, gy, tile, tile);

      // Tufos de grama e trevos em pixel art
      if (frac > 0.83 && gx > 24 && gx < W - 24 && gy > 24 && gy < H - 24) {
        const sway = Math.round(Math.sin(tick * 1.6 + gx) * 1);
        ctx.fillStyle = "#4d8432";
        ctx.fillRect(gx + 4 + sway, gy + 6, 2, 6);
        ctx.fillRect(gx + 8 + sway, gy + 4, 2, 8);
        ctx.fillRect(gx + 12 + sway, gy + 7, 2, 5);
      } else if (frac < 0.045 && gx > 32 && gy > 32 && gy < H - 32) {
        // Florzinha silvestre branca/amarela no gramado
        ctx.fillStyle = "#fffbeb";
        ctx.fillRect(gx + 6, gy + 6, 4, 4);
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(gx + 7, gy + 7, 2, 2);
      }
    }
  }

  // 2. Cercado de madeira rústica estilo fazendinha nas bordas superior e inferior
  const drawFenceRow = (yPos: number) => {
    // Trilho horizontal de madeira
    ctx.fillStyle = "#9c6334";
    ctx.fillRect(16, yPos + 4, W - 32, 4);
    ctx.fillStyle = "#784720";
    ctx.fillRect(16, yPos + 8, W - 32, 2);

    // Postes verticais a cada 36px
    for (let px = 16; px < W - 16; px += 36) {
      ctx.fillStyle = "#5c3414";
      ctx.fillRect(px - 1, yPos - 1, 10, 16);
      ctx.fillStyle = "#b57642";
      ctx.fillRect(px, yPos, 8, 14);
      ctx.fillStyle = "#d4955e";
      ctx.fillRect(px + 1, yPos + 1, 6, 3);
    }
  };
  drawFenceRow(8);
  drawFenceRow(H - 22);

  // Base de terra sob a Colmeia (sem trilha de quadrados pelo gramado)
  const drawDirtStamp = (cx: number, cy: number, radius: number) => {
    const r = Math.round(radius / 4) * 4;
    ctx.fillStyle = "#9e6f40";
    ctx.fillRect(Math.round(cx - r - 3), Math.round(cy - r - 3), r * 2 + 6, r * 2 + 6);
    ctx.fillStyle = "#cfa26e";
    ctx.fillRect(Math.round(cx - r), Math.round(cy - r), r * 2, r * 2);
    ctx.fillStyle = "#b88954";
    ctx.fillRect(Math.round(cx - r * 0.4), Math.round(cy + 2), 4, 4);
  };

  drawDirtStamp(hiveX, hiveY + 6, 30);
  void targetNodes;
}

/**
 * Desenha a Casa de Abelhas (Apiário Stardew Valley) em Pixel Art
 */
export function drawPixelHiveBase(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tick: number
) {
  const s = 3.2;
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));

  // Base de madeira no chão
  ctx.fillStyle = "#5c3414";
  ctx.fillRect(-9 * s, 4 * s, 18 * s, 2.5 * s);
  ctx.fillStyle = "#8c5227";
  ctx.fillRect(-8 * s, 3.5 * s, 16 * s, 2 * s);

  // Telhado e caixote de apiário / colmeia dourada
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(-5.5 * s, -6.5 * s, 11 * s, 2.5 * s);
  ctx.fillRect(-7.5 * s, -4 * s, 15 * s, 3 * s);
  ctx.fillRect(-8 * s, -1 * s, 16 * s, 3 * s);
  ctx.fillRect(-7.5 * s, 2 * s, 15 * s, 2.5 * s);

  // Divisórias de madeira/mel
  ctx.fillStyle = "#b45309";
  ctx.fillRect(-7.5 * s, -1.2 * s, 15 * s, 0.9 * s);
  ctx.fillRect(-7.5 * s, 1.8 * s, 15 * s, 0.9 * s);

  // Entrada escura da colmeia
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(-2.2 * s, 0.8 * s, 4.4 * s, 3.6 * s);

  // Gota de mel brilhando suavemente
  const glow = Math.sin(tick * 2) > 0 ? "#fef08a" : "#fbbf24";
  ctx.fillStyle = glow;
  ctx.fillRect(-4 * s, -3 * s, 2 * s, 1.2 * s);

  // Contorno pixelado
  ctx.strokeStyle = "#451a03";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-8 * s, -6.5 * s, 16 * s, 11 * s);

  // Placa curta e limpa: "Hive"
  ctx.font = "700 11px 'TT Norms Pro', sans-serif";
  ctx.fillStyle = "rgba(255, 251, 235, 0.96)";
  ctx.strokeStyle = "#78350f";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-28, 24, 56, 20, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#451a03";
  ctx.textAlign = "center";
  ctx.fillText("Hive", 0, 38);

  ctx.restore();
}

/**
 * Desenha um canteiro de terra arada + Flor em Pixel Art (Stardew Crop Plot)
 */
export function drawPixelFlowerNode(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  opts: {
    mapped: boolean;
    label: string;
    variant: "search" | "bag" | "identity" | "delivery" | "support";
    pulse: number;
    selected?: boolean;
  }
) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));

  const s = 3.2;
  const palette: Record<string, string> = {
    search: "#f43f5e",
    bag: "#f59e0b",
    identity: "#38bdf8",
    delivery: "#a855f7",
    support: "#fb7185",
  };
  const petalColor = opts.mapped ? palette[opts.variant] ?? "#f59e0b" : "#fbbf24";

  // 1. Canteiro quadrado de terra arada (Tilled Soil Plot estilo Stardew)
  ctx.fillStyle = "#4a2c14";
  ctx.fillRect(-24, -6, 48, 28);
  ctx.fillStyle = "#6e4423";
  ctx.fillRect(-22, -4, 44, 24);
  // Sulcos da terra arada
  ctx.fillStyle = "#59351a";
  ctx.fillRect(-18, 0, 36, 3);
  ctx.fillRect(-18, 7, 36, 3);
  ctx.fillRect(-18, 14, 36, 3);

  if (opts.selected) {
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 2;
    ctx.strokeRect(-25, -7, 50, 30);
  }

  // 2. Caule e folhas verdes
  ctx.fillStyle = "#15803d";
  ctx.fillRect(-2, -6, 4, 16);
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(-10, 2, 8, 4);
  ctx.fillRect(2, 0, 8, 4);

  // 3. Pétalas da flor balançando suavemente
  const sway = Math.round(Math.sin(opts.pulse * 1.6) * 1.5);
  ctx.fillStyle = petalColor;
  ctx.fillRect(-3.4 * s + sway, -4.2 * s, 6.8 * s, 3.2 * s);
  ctx.fillRect(-1.7 * s + sway, -5.8 * s, 3.4 * s, 6.4 * s);

  // Miolo dourado pixelado
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(-1.1 * s + sway, -3.6 * s, 2.2 * s, 2.2 * s);
  ctx.strokeStyle = "#451a03";
  ctx.lineWidth = 1;
  ctx.strokeRect(-1.1 * s + sway, -3.6 * s, 2.2 * s, 2.2 * s);

  // Etiqueta curta e limpa (sem subtítulo longo)
  ctx.font = "700 11px 'TT Norms Pro', sans-serif";
  const w = Math.max(ctx.measureText(opts.label).width + 16, 78);
  ctx.fillStyle = "rgba(255, 251, 235, 0.96)";
  ctx.strokeStyle = opts.mapped ? "#15803d" : "#78350f";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-w / 2, 24, w, 20, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1d1c1b";
  ctx.textAlign = "center";
  ctx.fillText(opts.label, 0, 38);

  ctx.restore();
}

/**
 * Desenha a Tag Pixel Art com Human Jitter (LENDO, PENSANDO..., DIGITANDO▋)
 */
export function drawPixelJitterTag(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  beeName: string,
  jitter: HumanJitterPhase,
  state: ScoutState | "QUEEN",
  tick: number,
  customAction?: string
) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy - 25));

  let actionLabel = customAction ?? "";
  let dotColor = "#007a53";

  if (!customAction) {
    if (state === "QUEEN") {
      actionLabel = "COORDINATING";
      dotColor = "#d97706";
    } else if (state === "QUARANTINED") {
      actionLabel = "RECOVERY";
      dotColor = "#c84b31";
    } else if (state === "INCUBATING") {
      actionLabel = "INCUBATING";
      dotColor = "#d97706";
    } else if (state === "STANDBY_READY") {
      actionLabel = "STANDBY";
      dotColor = "#007a53";
    } else if (jitter === "reading") {
      actionLabel = "READING";
      dotColor = "#0284c7";
    } else if (jitter === "thinking") {
      const dots = ".".repeat((Math.floor(tick * 2.5) % 3) + 1);
      actionLabel = `THINKING${dots}`;
      dotColor = "#d97706";
    } else if (jitter === "composing") {
      const cursor = Math.floor(tick * 3.5) % 2 === 0 ? "▋" : "";
      actionLabel = `COMPOSING${cursor}`;
      dotColor = "#007a53";
    } else {
      actionLabel = "FLYING";
    }
  } else {
    if (jitter === "reading") dotColor = "#0284c7";
    else if (jitter === "thinking") dotColor = "#d97706";
    else dotColor = "#007a53";
  }

  const fullText = `${beeName} · ${actionLabel}`;
  ctx.font = "700 10px 'TT Norms Pro', sans-serif";
  const w = ctx.measureText(fullText).width + 20;
  const h = 19;

  ctx.fillStyle = "rgba(255, 251, 235, 0.96)";
  ctx.strokeStyle = "#451a03";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h, w, h, 5);
  ctx.fill();
  ctx.stroke();

  // Quadrado pixelado colorido de estado
  ctx.fillStyle = dotColor;
  ctx.fillRect(-w / 2 + 6, -h + 6.5, 6, 6);

  ctx.fillStyle = "#1d1c1b";
  ctx.textAlign = "left";
  ctx.fillText(fullText, -w / 2 + 15, -6);

  ctx.restore();
}

/* ============================================================================
   1. PALCO PIXEL ART DO JARDIM (Fazendinha Stardew Valley + Voo Contínuo)
   ============================================================================ */
export const GardenInteractivePixelCanvas: React.FC<{
  mode: "missao" | "treino";
  flowers: PixelGardenFlower[];
  bees: PixelBeeActor[];
  selectedBeeId: string;
  selectedFlowerId?: string;
  onSelectBee: (beeId: string) => void;
  onSelectFlower?: (flowerId: string) => void;
}> = ({
  mode,
  flowers,
  bees,
  selectedBeeId,
  selectedFlowerId,
  onSelectBee,
  onSelectFlower,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitboxesRef = useRef<
    Array<{ beeId?: string; flowerId?: string; x: number; y: number; r: number }>
  >([]);

  // Guardar props em refs para NUNCA reiniciar o loop requestAnimationFrame
  const propsRef = useRef({
    mode,
    flowers,
    bees,
    selectedBeeId,
    selectedFlowerId,
  });
  propsRef.current = {
    mode,
    flowers,
    bees,
    selectedBeeId,
    selectedFlowerId,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;

    const render = (now: number) => {
      // Relógio monotônico contínuo (nunca reseta quando as tags mudam!)
      const tick = now / 1000;
      const {
        mode: curMode,
        flowers: curFlowers,
        bees: curBees,
        selectedBeeId: curSelectedId,
        selectedFlowerId: curSelectedFlowerId,
      } = propsRef.current;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(640, Math.floor(rect.width));
      const H = Math.max(420, Math.floor(rect.height));

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, W, H);

      const hiveX = W * 0.12;
      const hiveY = H * 0.5;

      const hitboxes: Array<{
        beeId?: string;
        flowerId?: string;
        x: number;
        y: number;
        r: number;
      }> = [];

      if (curMode === "missao") {
        const flowerCoords = curFlowers.map((fl) => ({
          fl,
          x: (fl.x / 100) * W,
          y: (fl.y / 100) * H,
        }));

        // 1. Gramado, cercas de madeira e trilhas de terra estilo Stardew Valley
        drawStardewMeadowBackground(
          ctx,
          W,
          H,
          hiveX,
          hiveY,
          flowerCoords.map((fc) => ({ x: fc.x, y: fc.y })),
          tick
        );

        // 2. Desenhar Colmeia à esquerda
        drawPixelHiveBase(ctx, hiveX, hiveY, tick);

        // 3. Desenhar os 5 Canteiros de Flores em Pixel Art
        flowerCoords.forEach(({ fl, x: fx, y: fy }, idx) => {
          const beeOnFlower = curBees.find((b) => b.flowerId === fl.id);
          const isFlowerSelected =
            curSelectedFlowerId === fl.id ||
            (beeOnFlower !== undefined && beeOnFlower.id === curSelectedId);
          drawPixelFlowerNode(ctx, fx, fy, {
            mapped: fl.status === "descoberto",
            label: fl.shortLabel,
            variant: fl.variant,
            pulse: tick + idx * 0.9,
            selected: isFlowerSelected,
          });
          hitboxes.push({
            flowerId: fl.id,
            beeId: beeOnFlower?.id,
            x: fx,
            y: fy,
            r: 36,
          });
        });

        // 4. Voo contínuo, calmo e orgânico de cada Abelha (sem reset!)
        if (curBees.length === 0) {
          ctx.save();
          const msg = "HIVE AT ZERO STATE · 0 SCOUTS IN FIELD — Click a Stage [?] or Launch Squad below";
          ctx.font = "700 11px 'TT Norms Pro', sans-serif";
          const bw = Math.min(W - 48, Math.max(ctx.measureText(msg).width + 28, 360));
          const bh = 26;
          const bx = W / 2 - bw / 2;
          const by = H - 56;
          ctx.fillStyle = "rgba(255, 251, 235, 0.96)";
          ctx.strokeStyle = "#78350f";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#b45309";
          ctx.fillRect(bx + 10, by + 9, 8, 8);
          ctx.fillStyle = "#1d1c1b";
          ctx.textAlign = "left";
          ctx.fillText(msg, bx + 24, by + 17);
          ctx.restore();
        }
        curBees.forEach((bee, idx) => {
          const fl =
            curFlowers.find((f) => f.id === bee.flowerId) ?? curFlowers[0];
          const fx = (fl.x / 100) * W;
          const fy = (fl.y / 100) * H;

          let bx = fx;
          let by = fy - 18;
          let facingLeft = false;

          if (bee.state === "QUARANTINED" || bee.state === "STANDBY_READY") {
            // Pousada calma abaixo da placa "Hive" sem sobrepor o rótulo
            bx = hiveX + 14 + Math.sin(tick * 0.9 + idx) * 5;
            by = hiveY + 86 + Math.cos(tick * 1.1 + idx) * 3;
          } else {
            // Ciclo contínuo de 20 segundos:
            // 0.00 -> 0.35: voa suavemente da Colmeia até a Flor
            // 0.35 -> 0.70: paira calmamente ao redor da Flor colhendo informações
            // 0.70 -> 1.00: retorna suavemente com pólen para a Colmeia
            const period = 20;
            const phase = ((tick + bee.phaseOffset * 3.7) % period) / period;

            const startX = hiveX + 28;
            const startY = hiveY - 4;
            const targetX = fx;
            const targetY = fy - 16;

            if (phase < 0.35) {
              const p = phase / 0.35;
              const smooth = p * p * (3 - 2 * p);
              const arc = Math.sin(smooth * Math.PI) * 28;
              bx = startX + (targetX - startX) * smooth;
              by = startY + (targetY - startY) * smooth - arc;
              facingLeft = false;
            } else if (phase < 0.72) {
              const hoverAngle = (tick * 1.35) + idx * 1.7;
              bx = targetX + Math.cos(hoverAngle) * 20;
              by = targetY - 4 + Math.sin(hoverAngle * 2) * 6;
              facingLeft = Math.sin(hoverAngle) > 0;
            } else {
              const p = (phase - 0.72) / 0.28;
              const smooth = p * p * (3 - 2 * p);
              const arc = Math.sin(smooth * Math.PI) * -22;
              bx = targetX + (startX - targetX) * smooth;
              by = targetY + (startY - targetY) * smooth - arc;
              facingLeft = true;
            }
          }

          const wingSpeed =
            bee.state === "QUARANTINED"
              ? 2
              : bee.jitter === "composing"
                ? 12
                : 8;

          drawPixelBee(ctx, bx, by, {
            scale: 3.0,
            state: bee.state,
            jitter: bee.jitter,
            wingFrame: Math.floor(tick * wingSpeed + idx),
            carryingPollen: bee.carryingPollen,
            facingLeft,
            selected: bee.id === curSelectedId,
          });

          drawPixelJitterTag(
            ctx,
            bx,
            by,
            bee.name,
            bee.jitter,
            bee.state,
            tick + bee.phaseOffset
          );

          hitboxes.push({ beeId: bee.id, x: bx, y: by, r: 28 });
        });
      } else {
        // MODO 2: JARDIM DE AQUECIMENTO (Conversa natural entre abelhas no gramado)
        const circles = [
          {
            cx: W * 0.44,
            cy: H * 0.36,
            title: "Circle 1 · Text",
          },
          {
            cx: W * 0.76,
            cy: H * 0.36,
            title: "Circle 2 · Voice",
          },
          {
            cx: W * 0.60,
            cy: H * 0.70,
            title: "Circle 3 · Pacing",
          },
        ];

        drawStardewMeadowBackground(
          ctx,
          W,
          H,
          hiveX,
          hiveY,
          circles.map((c) => ({ x: c.cx, y: c.cy })),
          tick
        );

        drawPixelHiveBase(ctx, hiveX, hiveY, tick);

        circles.forEach((c, cIdx) => {
          ctx.save();
          // Ondas suaves de conversa
          const waveR = 14 + (((tick + cIdx * 0.8) * 14) % 34);
          ctx.strokeStyle = "rgba(255, 251, 235, 0.55)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(c.cx, c.cy - 6, waveR, 0, Math.PI * 2);
          ctx.stroke();

          drawPixelFlowerNode(ctx, c.cx, c.cy - 6, {
            mapped: true,
            label: c.title,
            variant: cIdx === 0 ? "search" : cIdx === 1 ? "bag" : "delivery",
            pulse: tick + cIdx,
          });
          ctx.restore();
        });

        curBees.forEach((bee, idx) => {
          const c = circles[idx % circles.length] ?? circles[0];
          const side = idx % 2 === 0 ? -1 : 1;
          const bx = c.cx + side * 42 + Math.sin(tick * 1.1 + idx) * 5;
          const by = c.cy - 18 + Math.cos(tick * 1.4 + idx) * 5;

          drawPixelBee(ctx, bx, by, {
            scale: 3.0,
            state: "SANDBOX_MATURING",
            jitter: bee.jitter,
            wingFrame: Math.floor(tick * 9 + idx),
            carryingPollen: idx % 2 === 0,
            facingLeft: side > 0,
            selected: bee.id === curSelectedId,
          });

          drawPixelJitterTag(
            ctx,
            bx,
            by,
            bee.name,
            bee.jitter,
            "SANDBOX_MATURING",
            tick + idx
          );

          hitboxes.push({ beeId: bee.id, x: bx, y: by, r: 28 });
        });
      }

      hitboxesRef.current = hitboxes;
      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    for (let i = hitboxesRef.current.length - 1; i >= 0; i--) {
      const hb = hitboxesRef.current[i];
      if (Math.hypot(x - hb.x, y - hb.y) <= hb.r) {
        if (hb.flowerId && onSelectFlower) {
          onSelectFlower(hb.flowerId);
        }
        if (hb.beeId) {
          onSelectBee(hb.beeId);
        }
        return;
      }
    }
  };

  return (
    <div
      className="hf-garden-canvas"
      style={{
        padding: 0,
        overflow: "hidden",
        border: "2px solid #5c3414",
        boxShadow: "0 10px 28px rgba(29, 28, 27, 0.10)",
      }}
    >
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        style={{
          width: "100%",
          height: "100%",
          minHeight: 430,
          display: "block",
          cursor: "pointer",
        }}
      />
    </div>
  );
};

/* ============================================================================
   2. MINI-HABITAT PIXEL ART PARA CADA ABELHA (Submenu "Swarm" & "Incubator")
   ============================================================================ */
export const BeeHabitatMiniCanvas: React.FC<{
  bee: PixelBeeActor;
}> = ({ bee }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const beeRef = useRef(bee);
  beeRef.current = bee;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;

    const render = (now: number) => {
      const curBee = beeRef.current;
      const tick = now / 1000 + curBee.phaseOffset;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(240, Math.floor(rect.width));
      const H = Math.max(108, Math.floor(rect.height));

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, W, H);

      if (
        curBee.state === "ACTIVE_EXTERNAL" ||
        curBee.state === "SANDBOX_MATURING"
      ) {
        // 1. Gramado Stardew Valley idêntico ao Sandbox (blocos 16x16 + tufos de grama + florzinhas)
        const tile = 16;
        for (let gx = 0; gx < W; gx += tile) {
          for (let gy = 0; gy < H; gy += tile) {
            const hash = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
            const frac = hash - Math.floor(hash);
            if (frac < 0.36) {
              ctx.fillStyle = "#76b852";
            } else if (frac < 0.72) {
              ctx.fillStyle = "#6eat4b";
            } else {
              ctx.fillStyle = "#80c25c";
            }
            ctx.fillRect(gx, gy, tile, tile);

            if (frac > 0.82 && gx > 16 && gx < W - 80 && gy > 14 && gy < H - 18) {
              const sway = Math.round(Math.sin(tick * 1.6 + gx) * 1);
              ctx.fillStyle = "#4d8432";
              ctx.fillRect(gx + 4 + sway, gy + 6, 2, 6);
              ctx.fillRect(gx + 8 + sway, gy + 4, 2, 8);
              ctx.fillRect(gx + 12 + sway, gy + 7, 2, 5);
            } else if (frac < 0.05 && gx > 20 && gx < W - 80 && gy > 18 && gy < H - 18) {
              ctx.fillStyle = "#fffbeb";
              ctx.fillRect(gx + 6, gy + 6, 4, 4);
              ctx.fillStyle = "#f59e0b";
              ctx.fillRect(gx + 7, gy + 7, 2, 2);
            }
          }
        }

        // 2. Canteiro de terra arada + Flor idêntico ao Sandbox (drawPixelFlowerNode)
        const fx = Math.round(W - 54);
        const fy = Math.round(H * 0.62);
        const s = 3.2;
        const flowerColors: Record<string, string> = {
          "product-discovery": "#f43f5e",
          "bag-review": "#f59e0b",
          "identification": "#38bdf8",
          "identity-cpf": "#38bdf8",
          "delivery-payment": "#a855f7",
          "delivery-pickup": "#a855f7",
          "order-confirmation": "#fb7185",
          "order-tracking": "#fb7185",
          "stage-1": "#f43f5e",
          "stage-2": "#f59e0b",
          "stage-3": "#38bdf8",
          "stage-4": "#a855f7",
          "stage-5": "#fb7185",
        };
        const petalColor = flowerColors[curBee.flowerId] ?? "#f59e0b";

        ctx.save();
        ctx.translate(fx, fy);
        ctx.fillStyle = "#4a2c14";
        ctx.fillRect(-24, -6, 48, 28);
        ctx.fillStyle = "#6e4423";
        ctx.fillRect(-22, -4, 44, 24);
        ctx.fillStyle = "#59351a";
        ctx.fillRect(-18, 0, 36, 3);
        ctx.fillRect(-18, 7, 36, 3);
        ctx.fillRect(-18, 14, 36, 3);

        ctx.fillStyle = "#15803d";
        ctx.fillRect(-2, -6, 4, 16);
        ctx.fillStyle = "#22c55e";
        ctx.fillRect(-10, 2, 8, 4);
        ctx.fillRect(2, 0, 8, 4);

        const sway = Math.round(Math.sin(tick * 1.6) * 1.5);
        ctx.fillStyle = petalColor;
        ctx.fillRect(-3.4 * s + sway, -4.2 * s, 6.8 * s, 3.2 * s);
        ctx.fillRect(-1.7 * s + sway, -5.8 * s, 3.4 * s, 6.4 * s);

        ctx.fillStyle = "#fef08a";
        ctx.fillRect(-1.1 * s + sway, -3.6 * s, 2.2 * s, 2.2 * s);
        ctx.strokeStyle = "#451a03";
        ctx.lineWidth = 1;
        ctx.strokeRect(-1.1 * s + sway, -3.6 * s, 2.2 * s, 2.2 * s);
        ctx.restore();
      } else {
        // Interior de favo dourado para abelhas na Colmeia (Standby / Incubating / Recovery)
        ctx.fillStyle = "#fef3c7";
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = "rgba(217, 119, 6, 0.22)";
        ctx.lineWidth = 1;
        for (let gx = 14; gx < W - 14; gx += 26) {
          ctx.strokeRect(gx, 16, 18, 18);
          ctx.strokeRect(gx + 11, 46, 18, 18);
        }
      }

      const bx =
        curBee.state === "QUARANTINED" || curBee.state === "INCUBATING"
          ? W * 0.46
          : W * 0.42 + Math.sin(tick * 1.2) * 16;
      const by =
        curBee.state === "QUARANTINED"
          ? H * 0.62
          : H * 0.58 + Math.cos(tick * 1.6) * 4;

      const wingSpeed =
        curBee.state === "QUARANTINED" || curBee.state === "INCUBATING"
          ? 2
          : curBee.jitter === "composing"
            ? 12
            : 8;

      drawPixelBee(ctx, bx, by, {
        scale: 3.0,
        state: curBee.state,
        jitter: curBee.jitter,
        wingFrame: Math.floor(tick * wingSpeed),
        carryingPollen: curBee.carryingPollen,
        facingLeft: Math.cos(tick * 1.2) < 0,
      });

      drawPixelJitterTag(
        ctx,
        bx,
        by,
        curBee.name,
        curBee.jitter,
        curBee.state,
        tick
      );

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      style={{
        width: "100%",
        height: 108,
        borderRadius: 10,
        overflow: "hidden",
        border: "2px solid #5c3414",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
};

/* ============================================================================
   3. MINI-CENA PIXEL ART DE ETAPA DESCOBERTA (Submenu "Jornada")
   ============================================================================ */
export const FlowerStepMiniCanvas: React.FC<{
  flower: PixelGardenFlower;
  beeName: string;
}> = ({ flower, beeName }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ flower, beeName });
  propsRef.current = { flower, beeName };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;

    const render = (now: number) => {
      const { flower: curFlower, beeName: curBeeName } = propsRef.current;
      const tick = now / 1000 + curFlower.stepNumber;
      const dpr = window.devicePixelRatio || 1;
      const W = 280;
      const H = 74;

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, W, H);

      // Gramado Stardew
      ctx.fillStyle = "#76b852";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#6eat4b";
      for (let gx = 0; gx < W; gx += 16) {
        if (gx % 32 === 0) ctx.fillRect(gx, 0, 16, H);
      }

      // Canteiro + Flor à direita
      const fx = W - 48;
      const fy = 42;
      ctx.fillStyle = "#6e4423";
      ctx.fillRect(fx - 16, fy + 2, 32, 20);
      ctx.fillStyle = "#15803d";
      ctx.fillRect(fx - 2, fy - 4, 4, 14);
      ctx.fillStyle = curFlower.status === "descoberto" ? "#f43f5e" : "#f59e0b";
      ctx.fillRect(fx - 9, fy - 10, 18, 9);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(fx - 3, fy - 8, 6, 6);

      // Abelha coletando pólen
      const bx = W * 0.36 + Math.sin(tick * 1.2) * 14;
      const by = 46 + Math.cos(tick * 1.6) * 3;

      drawPixelBee(ctx, bx, by, {
        scale: 2.3,
        state: "ACTIVE_EXTERNAL",
        jitter: curFlower.status === "descoberto" ? "composing" : "reading",
        wingFrame: Math.floor(tick * 9),
        carryingPollen: curFlower.status === "descoberto",
      });

      drawPixelJitterTag(
        ctx,
        bx,
        by - 1,
        curBeeName,
        curFlower.status === "descoberto" ? "composing" : "reading",
        "ACTIVE_EXTERNAL",
        tick,
        curFlower.status === "descoberto" ? "MAPPED" : "EXPLORING"
      );

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      style={{
        width: "100%",
        height: 74,
        borderRadius: 10,
        overflow: "hidden",
        border: "1.5px solid rgba(92, 52, 20, 0.22)",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
};

/* ============================================================================
   4. PALCO DA COLÔNIA 2D (Version D1 — Sculpted Living Comb, Minimal Text)
   ============================================================================ */
const DEFAULT_QUEEN_COLONY_BEES: PixelBeeActor[] = [
  {
    id: "bee-scout-007",
    name: "Scout-007",
    role: "Explorer",
    state: "INCUBATING",
    jitter: "idle",
    activity: "Cocoon",
    lastMessage: "",
    daysAlive: 1,
    healthLabel: "Cocoon",
    flowerId: "stage-1",
    carryingPollen: false,
    phaseOffset: 0.4,
  },
  {
    id: "bee-scout-006",
    name: "Scout-006",
    role: "Auditor",
    state: "SANDBOX_MATURING",
    jitter: "composing",
    activity: "Warmup",
    lastMessage: "",
    daysAlive: 2,
    healthLabel: "Warmup",
    flowerId: "stage-2",
    carryingPollen: false,
    phaseOffset: 1.5,
  },
  {
    id: "bee-scout-005",
    name: "Scout-005",
    role: "Direct",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby",
    lastMessage: "",
    daysAlive: 6,
    healthLabel: "Standby",
    flowerId: "stage-3",
    carryingPollen: false,
    phaseOffset: 2.3,
  },
  {
    id: "bee-scout-004",
    name: "Scout-004",
    role: "Coupons",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby",
    lastMessage: "",
    daysAlive: 5,
    healthLabel: "Standby",
    flowerId: "stage-4",
    carryingPollen: false,
    phaseOffset: 3.1,
  },
  {
    id: "bee-scout-001",
    name: "Scout-001",
    role: "Explorer",
    state: "ACTIVE_EXTERNAL",
    jitter: "reading",
    activity: "Discovery",
    lastMessage: "",
    daysAlive: 12,
    healthLabel: "In Field",
    flowerId: "stage-1",
    carryingPollen: true,
    phaseOffset: 0.8,
  },
  {
    id: "bee-scout-002",
    name: "Scout-002",
    role: "Coupons",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby Pool",
    lastMessage: "",
    daysAlive: 9,
    healthLabel: "Standby",
    flowerId: "stage-2",
    carryingPollen: false,
    phaseOffset: 2.0,
  },
  {
    id: "bee-scout-003",
    name: "Scout-003",
    role: "Auditor",
    state: "STANDBY_READY",
    jitter: "idle",
    activity: "Standby Pool",
    lastMessage: "",
    daysAlive: 11,
    healthLabel: "Standby",
    flowerId: "stage-3",
    carryingPollen: false,
    phaseOffset: 3.6,
  },
  {
    id: "bee-scout-008",
    name: "Scout-008",
    role: "Direct",
    state: "QUARANTINED",
    jitter: "idle",
    activity: "Recovery",
    lastMessage: "",
    daysAlive: 14,
    healthLabel: "Recovery",
    flowerId: "stage-5",
    carryingPollen: false,
    phaseOffset: 4.2,
  },
];

function tracePointyHex(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 180) * (60 * i - 30);
    const px = cx + r * Math.cos(ang);
    const py = cy + r * Math.sin(ang);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawMinimalBeeNamePill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  name: string,
  dotColor: string,
  opts?: {
    isQueen?: boolean;
    hovered?: boolean;
    roleHint?: string;
    compact?: boolean;
  }
) {
  ctx.save();
  const isCompactPill = Boolean(opts?.compact && !opts?.hovered && !opts?.isQueen);
  const shortName = isCompactPill
    ? name.replace(/^Scout-0?(\d+)$/i, "S-$1")
    : name;
  const label =
    opts?.hovered && opts?.roleHint ? `${name} · ${opts.roleHint}` : shortName;
  ctx.font = opts?.isQueen
    ? "700 10.5px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif"
    : isCompactPill
      ? "600 9px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif"
      : "600 10px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif";
  const textW = ctx.measureText(label).width;
  const w = Math.max(
    opts?.isQueen ? 62 : isCompactPill ? 36 : 52,
    textW + (isCompactPill ? 14 : 22)
  );
  const h = opts?.isQueen ? 19 : isCompactPill ? 14 : 17;
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);

  ctx.fillStyle = opts?.hovered
    ? "#FFFBEB"
    : "rgba(255, 253, 248, 0.94)";
  ctx.strokeStyle = opts?.isQueen
    ? "#D97706"
    : opts?.hovered
      ? "#B45309"
      : "rgba(180, 130, 50, 0.36)";
  ctx.lineWidth = opts?.isQueen || opts?.hovered ? 1.3 : 1;

  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.stroke();

  // Status dot
  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(x + (isCompactPill ? 6.5 : 9), cy, isCompactPill ? 2.2 : 2.7, 0, Math.PI * 2);
  ctx.fill();

  // Clean short name
  ctx.fillStyle = "#1E1B18";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + (isCompactPill ? 11 : 15), cy + 0.5);
  ctx.restore();
  return { left: x, right: x + w, top: y, bottom: y + h };
}

export type ColonyChamberId =
  | "incubator"
  | "standby"
  | "swarm"
  | "recovery"
  | "queen";

export const QueenBannerPixelCanvas: React.FC<{
  bees?: PixelBeeActor[];
  onSelectBee?: (beeName: string) => void;
  onSelectChamber?: (chamber: ColonyChamberId) => void;
}> = ({ bees, onSelectBee, onSelectChamber }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitBoxesRef = useRef<
    Array<{
      id: string;
      name: string;
      x: number;
      y: number;
      pillCx?: number;
      pillCy?: number;
      left: number;
      right: number;
      top: number;
      bottom: number;
      isQueen?: boolean;
    }>
  >([]);
  const chamberBoxesRef = useRef<
    Array<{
      chamber: ColonyChamberId;
      left: number;
      right: number;
      top: number;
      bottom: number;
    }>
  >([]);
  const hoveredBeeRef = useRef<string | null>(null);
  const hoveredChamberRef = useRef<ColonyChamberId | null>(null);
  const propsRef = useRef({ bees });
  propsRef.current = { bees };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;

    const render = (now: number) => {
      const tick = now / 1000;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(360, Math.floor(rect.width));
      const H = Math.max(240, Math.floor(rect.height));

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Warm-Paper Stage Background
      ctx.fillStyle = "#FAF4E6";
      ctx.fillRect(0, 0, W, H);

      // Faint background honeycomb pattern outside the capsule
      const bgR = 16;
      const bgDx = Math.sqrt(3) * bgR;
      const bgDy = 1.5 * bgR;
      ctx.strokeStyle = "rgba(217, 155, 56, 0.11)";
      ctx.lineWidth = 0.8;
      for (let row = 0; row < Math.ceil(H / bgDy) + 1; row++) {
        const cy = row * bgDy;
        for (let col = 0; col < Math.ceil(W / bgDx) + 1; col++) {
          const cx = col * bgDx + (row % 2 === 1 ? bgDx / 2 : 0);
          tracePointyHex(ctx, cx, cy, bgR - 0.5);
          ctx.stroke();
        }
      }

      // 2. Outer Organic 2D Sculpted Beeswax Colony Capsule
      const padX = Math.max(10, Math.round(W * 0.02));
      const padY = 12;
      const capX = padX;
      const capY = padY;
      const capW = W - padX * 2;
      const capH = H - padY * 2;
      const capR = Math.min(44, capH * 0.22);

      // Outer golden wax shell
      const waxGrad = ctx.createLinearGradient(capX, capY, capX, capY + capH);
      waxGrad.addColorStop(0, "#ECCB78");
      waxGrad.addColorStop(0.5, "#E2B555");
      waxGrad.addColorStop(1, "#D49B35");

      ctx.fillStyle = waxGrad;
      ctx.strokeStyle = "#C48425";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(capX, capY, capW, capH, capR);
      ctx.fill();
      ctx.stroke();

      // Inner sculpted wax rim highlight
      const inPad = 7;
      const inX = capX + inPad;
      const inY = capY + inPad;
      const inW = capW - inPad * 2;
      const inH = capH - inPad * 2;
      const inR = Math.max(26, capR - 6);

      ctx.fillStyle = "#F4DC9B";
      ctx.strokeStyle = "#D69834";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(inX, inY, inW, inH, inR);
      ctx.fill();
      ctx.stroke();

      // 3. Five Sculpted Chambers Geometry (Responsive proportions)
      const isCompact = W < 900;
      const chPad = 6;
      const cLeft = inX + chPad;
      const cRight = inX + inW - chPad;
      const cTop = inY + chPad;
      const cBot = inY + inH - chPad;
      const cMidY = Math.round((cTop + cBot) / 2);
      const wallGap = 7; // sculpted wax partition thickness
      const cornerR = Math.max(20, inR - 6);

      // Central Queen's Chamber vertices (hexagonal-sided royal atrium)
      const qTopLeftX = Math.round(W * (isCompact ? 0.355 : 0.34));
      const qTopRightX = Math.round(W * (isCompact ? 0.645 : 0.66));
      const qMidLeftX = Math.round(W * (isCompact ? 0.315 : 0.285));
      const qMidRightX = Math.round(W * (isCompact ? 0.685 : 0.715));
      const qCx = Math.round(W * 0.5);
      const qCy = cMidY;

      const hoveredChamber = hoveredChamberRef.current;

      // Helper to fill & stroke a chamber path and optionally clip honeycomb inside
      const renderChamberSurface = (
        buildPath: () => void,
        fillStyle: string | CanvasGradient,
        strokeColor: string,
        combStroke: string,
        isHoveredChamber: boolean
      ) => {
        ctx.save();
        buildPath();
        ctx.fillStyle = fillStyle;
        ctx.fill();
        ctx.clip();

        // Subtle internal honeycomb lattice
        const hr = 14;
        const hdx = Math.sqrt(3) * hr;
        const hdy = 1.5 * hr;
        ctx.strokeStyle = combStroke;
        ctx.lineWidth = 0.75;
        for (let r = 0; r < Math.ceil(H / hdy) + 1; r++) {
          const hy = r * hdy;
          for (let c = 0; c < Math.ceil(W / hdx) + 1; c++) {
            const hx = c * hdx + (r % 2 === 1 ? hdx / 2 : 0);
            tracePointyHex(ctx, hx, hy, hr - 0.6);
            ctx.stroke();
          }
        }
        ctx.restore();

        ctx.save();
        buildPath();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isHoveredChamber ? 2.2 : 1.5;
        ctx.stroke();
        ctx.restore();
      };

      // 3A. TOP-LEFT: INCUBATOR CHAMBER
      const tlBotY = cMidY - wallGap / 2;
      const tlRightTopX = qTopLeftX - wallGap;
      const tlRightBotX = qMidLeftX - wallGap;
      renderChamberSurface(
        () => {
          ctx.beginPath();
          ctx.moveTo(cLeft + cornerR, cTop);
          ctx.lineTo(tlRightTopX - 10, cTop);
          ctx.quadraticCurveTo(tlRightTopX, cTop, tlRightTopX - 3, cTop + 10);
          ctx.lineTo(tlRightBotX + 3, tlBotY - 10);
          ctx.quadraticCurveTo(tlRightBotX, tlBotY, tlRightBotX - 10, tlBotY);
          ctx.lineTo(cLeft + 12, tlBotY);
          ctx.quadraticCurveTo(cLeft, tlBotY, cLeft, tlBotY - 12);
          ctx.lineTo(cLeft, cTop + cornerR);
          ctx.quadraticCurveTo(cLeft, cTop, cLeft + cornerR, cTop);
          ctx.closePath();
        },
        hoveredChamber === "incubator" ? "#FFF9EA" : "#FDF6E4",
        hoveredChamber === "incubator" ? "#B45309" : "#C88A2E",
        "rgba(217, 155, 56, 0.20)",
        hoveredChamber === "incubator"
      );

      // 3B. BOTTOM-LEFT: STANDBY CHAMBER
      const blTopY = cMidY + wallGap / 2;
      renderChamberSurface(
        () => {
          ctx.beginPath();
          ctx.moveTo(cLeft + 12, blTopY);
          ctx.lineTo(tlRightBotX - 10, blTopY);
          ctx.quadraticCurveTo(tlRightBotX, blTopY, tlRightBotX + 3, blTopY + 10);
          ctx.lineTo(tlRightTopX - 3, cBot - 10);
          ctx.quadraticCurveTo(tlRightTopX, cBot, tlRightTopX - 10, cBot);
          ctx.lineTo(cLeft + cornerR, cBot);
          ctx.quadraticCurveTo(cLeft, cBot, cLeft, cBot - cornerR);
          ctx.lineTo(cLeft, blTopY + 12);
          ctx.quadraticCurveTo(cLeft, blTopY, cLeft + 12, blTopY);
          ctx.closePath();
        },
        hoveredChamber === "standby" ? "#F6FBF5" : "#F2F7F1",
        hoveredChamber === "standby" ? "#0F766E" : "#6B9683",
        "rgba(107, 150, 131, 0.18)",
        hoveredChamber === "standby"
      );

      // 3C. TOP-RIGHT: ACTIVE SWARM CHAMBER
      const trLeftTopX = qTopRightX + wallGap;
      const trLeftBotX = qMidRightX + wallGap;
      renderChamberSurface(
        () => {
          ctx.beginPath();
          ctx.moveTo(trLeftTopX + 10, cTop);
          ctx.lineTo(cRight - cornerR, cTop);
          ctx.quadraticCurveTo(cRight, cTop, cRight, cTop + cornerR);
          ctx.lineTo(cRight, tlBotY - 12);
          ctx.quadraticCurveTo(cRight, tlBotY, cRight - 12, tlBotY);
          ctx.lineTo(trLeftBotX + 10, tlBotY);
          ctx.quadraticCurveTo(trLeftBotX, tlBotY, trLeftBotX - 3, tlBotY - 10);
          ctx.lineTo(trLeftTopX + 3, cTop + 10);
          ctx.quadraticCurveTo(trLeftTopX, cTop, trLeftTopX + 10, cTop);
          ctx.closePath();
        },
        hoveredChamber === "swarm" ? "#FFF8DF" : "#FEF4D6",
        hoveredChamber === "swarm" ? "#B45309" : "#C88A2E",
        "rgba(217, 155, 56, 0.22)",
        hoveredChamber === "swarm"
      );

      // 3D. BOTTOM-RIGHT: RECOVERY CHAMBER
      renderChamberSurface(
        () => {
          ctx.beginPath();
          ctx.moveTo(trLeftBotX + 10, blTopY);
          ctx.lineTo(cRight - 12, blTopY);
          ctx.quadraticCurveTo(cRight, blTopY, cRight, blTopY + 12);
          ctx.lineTo(cRight, cBot - cornerR);
          ctx.quadraticCurveTo(cRight, cBot, cRight - cornerR, cBot);
          ctx.lineTo(trLeftTopX + 10, cBot);
          ctx.quadraticCurveTo(trLeftTopX, cBot, trLeftTopX + 3, cBot - 10);
          ctx.lineTo(trLeftBotX - 3, blTopY + 10);
          ctx.quadraticCurveTo(trLeftBotX, blTopY, trLeftBotX + 10, blTopY);
          ctx.closePath();
        },
        hoveredChamber === "recovery" ? "#FDF5F0" : "#FBF1EB",
        hoveredChamber === "recovery" ? "#9A3412" : "#C47D62",
        "rgba(196, 125, 98, 0.18)",
        hoveredChamber === "recovery"
      );

      // 3E. CENTER: QUEEN'S ROYAL CHAMBER (Largest Central Sanctuary)
      const qGrad = ctx.createRadialGradient(
        qCx,
        qCy,
        12,
        qCx,
        qCy,
        Math.max(120, (qMidRightX - qMidLeftX) * 0.52)
      );
      qGrad.addColorStop(0, "#FFF9DB");
      qGrad.addColorStop(0.65, "#FDE69E");
      qGrad.addColorStop(1, "#FBF1D4");

      renderChamberSurface(
        () => {
          ctx.beginPath();
          ctx.moveTo(qTopLeftX + 12, cTop);
          ctx.lineTo(qTopRightX - 12, cTop);
          ctx.quadraticCurveTo(qTopRightX, cTop, qTopRightX + 4, cTop + 10);
          ctx.lineTo(qMidRightX - 3, qCy - 8);
          ctx.quadraticCurveTo(qMidRightX, qCy, qMidRightX - 3, qCy + 8);
          ctx.lineTo(qTopRightX + 4, cBot - 10);
          ctx.quadraticCurveTo(qTopRightX, cBot, qTopRightX - 12, cBot);
          ctx.lineTo(qTopLeftX + 12, cBot);
          ctx.quadraticCurveTo(qTopLeftX, cBot, qTopLeftX - 4, cBot - 10);
          ctx.lineTo(qMidLeftX + 3, qCy + 8);
          ctx.quadraticCurveTo(qMidLeftX, qCy, qMidLeftX + 3, qCy - 8);
          ctx.lineTo(qTopLeftX - 4, cTop + 10);
          ctx.quadraticCurveTo(qTopLeftX, cTop, qTopLeftX + 12, cTop);
          ctx.closePath();
        },
        qGrad,
        "#B45309",
        "rgba(217, 119, 6, 0.22)",
        hoveredChamber === "queen"
      );

      // Record chamber hitboxes for click & hover routing
      chamberBoxesRef.current = [
        {
          chamber: "incubator",
          left: cLeft,
          right: tlRightTopX,
          top: cTop,
          bottom: tlBotY,
        },
        {
          chamber: "standby",
          left: cLeft,
          right: tlRightTopX,
          top: blTopY,
          bottom: cBot,
        },
        {
          chamber: "swarm",
          left: trLeftTopX,
          right: cRight,
          top: cTop,
          bottom: tlBotY,
        },
        {
          chamber: "recovery",
          left: trLeftTopX,
          right: cRight,
          top: blTopY,
          bottom: cBot,
        },
        {
          chamber: "queen",
          left: qMidLeftX,
          right: qMidRightX,
          top: cTop,
          bottom: cBot,
        },
      ];

      // 4. Four Sculpted Wax Passages (Thresholds) + Subtle Flowing Telemetry Particles
      const passages = [
        {
          x: (qTopLeftX + qMidLeftX) / 2 - 2,
          y: (cTop + qCy) / 2 + 4,
          ang: -24,
          col: "#F59E0B",
        },
        {
          x: (qTopLeftX + qMidLeftX) / 2 - 2,
          y: (cBot + qCy) / 2 - 4,
          ang: 24,
          col: "#0F766E",
        },
        {
          x: (qTopRightX + qMidRightX) / 2 + 2,
          y: (cTop + qCy) / 2 + 4,
          ang: 24,
          col: "#D97706",
        },
        {
          x: (qTopRightX + qMidRightX) / 2 + 2,
          y: (cBot + qCy) / 2 - 4,
          ang: -24,
          col: "#C85A32",
        },
      ];

      passages.forEach((p, idx) => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.ang * Math.PI) / 180);
        ctx.fillStyle = "#FFF9EA";
        ctx.strokeStyle = "#C88A2E";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-9, -5.5, 18, 11, 5.5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Subtle organic telemetry mote drifting between passage and Queen's Royal Cell
        const tFlow = (tick * 0.45 + idx * 0.27) % 1;
        const mx = p.x + (qCx - p.x) * tFlow;
        const my = p.y + (qCy - p.y) * tFlow;
        ctx.save();
        ctx.fillStyle = p.col;
        ctx.globalAlpha = Math.sin(tFlow * Math.PI) * 0.55;
        ctx.beginPath();
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 5. Internal Functional Cell Clusters (Shown on wide viewports; hidden on compact widths to prevent overlaps)
      if (!isCompact) {
        const cellR = Math.max(10, Math.min(13.5, W * 0.013));

        // 5A. Incubator Brood Cells (far left of Incubator Chamber)
        const broodBaseX = cLeft + 34;
        const broodBaseY = cTop + (tlBotY - cTop) * 0.56;
        const broodOffsets = [
          [0, -cellR * 1.5],
          [cellR * 1.73, -cellR * 1.5],
          [cellR * 0.86, 0],
          [0, cellR * 1.5],
        ];
        broodOffsets.forEach(([dx, dy], i) => {
          const hx = broodBaseX + dx;
          const hy = broodBaseY + dy;
          tracePointyHex(ctx, hx, hy, cellR);
          ctx.fillStyle = i % 2 === 0 ? "#FEF3C7" : "#FFFBEB";
          ctx.fill();
          ctx.strokeStyle = "#D99B38";
          ctx.lineWidth = 1.1;
          ctx.stroke();
          // Tiny white larva C-shape
          ctx.fillStyle = "#FFFFFF";
          ctx.strokeStyle = "#D9B36C";
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.ellipse(hx, hy + 0.5, 3.8, 2.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });

        // 5B. Standby Cells (far left of Standby Chamber)
        const stBaseX = cLeft + 34;
        const stBaseY = blTopY + (cBot - blTopY) * 0.58;
        [
          [0, -cellR * 0.8],
          [cellR * 1.73, -cellR * 0.8],
          [cellR * 0.86, cellR * 0.7],
        ].forEach(([dx, dy]) => {
          tracePointyHex(ctx, stBaseX + dx, stBaseY + dy, cellR);
          ctx.fillStyle = "rgba(216, 234, 223, 0.7)";
          ctx.fill();
          ctx.strokeStyle = "#6B9683";
          ctx.lineWidth = 1.1;
          ctx.stroke();
        });

        // 5C. Active Swarm Findings Byproduct Cells (far right of Active Swarm Chamber)
        const swBaseX = cRight - 46;
        const swBaseY = cTop + (tlBotY - cTop) * 0.56;
        const byproductOffsets = [
          [-cellR * 0.86, -cellR * 1.5],
          [cellR * 0.86, -cellR * 1.5],
          [0, 0],
          [cellR * 1.73, 0],
          [-cellR * 0.86, cellR * 1.5],
        ];
        byproductOffsets.forEach(([dx, dy], i) => {
          const hx = swBaseX + dx;
          const hy = swBaseY + dy;
          const pulse = 0.72 + Math.sin(tick * 2.2 + i) * 0.18;
          tracePointyHex(ctx, hx, hy, cellR);
          ctx.fillStyle = i % 2 === 0 ? "#FCD34D" : "#F59E0B";
          ctx.globalAlpha = pulse;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = "#B45309";
          ctx.lineWidth = 1.1;
          ctx.stroke();
        });

        // 5D. Recovery Cells (far right of Recovery Chamber)
        const rcBaseX = cRight - 46;
        const rcBaseY = blTopY + (cBot - blTopY) * 0.58;
        [
          [-cellR * 0.86, -cellR * 0.8],
          [cellR * 0.86, -cellR * 0.8],
          [0, cellR * 0.7],
        ].forEach(([dx, dy]) => {
          tracePointyHex(ctx, rcBaseX + dx, rcBaseY + dy, cellR);
          ctx.fillStyle = "rgba(246, 219, 208, 0.75)";
          ctx.fill();
          ctx.strokeStyle = "#C47D62";
          ctx.lineWidth = 1.1;
          ctx.stroke();
        });
      }

      // 5E. Central Hexagonal Royal Cell Sanctuary for the Queen (Centered cleanly without floating hexagons)
      const royalR = Math.min(48, (cBot - cTop) * 0.24);
      const royalCy = qCy + 4;
      tracePointyHex(ctx, qCx, royalCy, royalR);
      ctx.fillStyle = "rgba(255, 253, 248, 0.94)";
      ctx.fill();
      ctx.strokeStyle = "#D97706";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      tracePointyHex(ctx, qCx, royalCy, royalR - 5);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = "rgba(217, 119, 6, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // 6. Ultra-Clean Single-Line Chamber Labels (Minimal Text)
      ctx.save();
      ctx.font =
        "700 9.5px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif";
      ctx.textBaseline = "top";

      // Top-Left: INCUBATOR
      ctx.fillStyle =
        hoveredChamber === "incubator"
          ? "#78350F"
          : "rgba(154, 91, 19, 0.78)";
      ctx.textAlign = "left";
      ctx.fillText("INCUBATOR", cLeft + 22, cTop + 12);

      // Bottom-Left: STANDBY
      ctx.fillStyle =
        hoveredChamber === "standby"
          ? "#064E3B"
          : "rgba(31, 94, 75, 0.78)";
      ctx.textAlign = "left";
      ctx.fillText("STANDBY", cLeft + 22, blTopY + 12);

      // Center: QUEEN'S CHAMBER
      ctx.fillStyle = "rgba(120, 53, 15, 0.85)";
      ctx.textAlign = "center";
      ctx.fillText("QUEEN'S CHAMBER", qCx, cTop + 11);

      // Top-Right: ACTIVE SWARM
      ctx.fillStyle =
        hoveredChamber === "swarm"
          ? "#78350F"
          : "rgba(146, 64, 14, 0.80)";
      ctx.textAlign = "right";
      ctx.fillText("ACTIVE SWARM", cRight - 22, cTop + 12);

      // Bottom-Right: RECOVERY
      ctx.fillStyle =
        hoveredChamber === "recovery"
          ? "#7C2D12"
          : "rgba(154, 52, 18, 0.78)";
      ctx.textAlign = "right";
      ctx.fillText("RECOVERY", cRight - 22, blTopY + 12);
      ctx.restore();

      // 7. Render Queen + Live Colony Bees in Their Functional Chambers
      const activeBees =
        propsRef.current.bees !== undefined
          ? propsRef.current.bees
          : DEFAULT_QUEEN_COLONY_BEES;

      const incubatorBees = activeBees.filter(
        (b) => b.state === "INCUBATING" || b.state === "SANDBOX_MATURING"
      );
      const standbyBees = activeBees.filter(
        (b) => b.state === "STANDBY_READY"
      );
      const swarmBees = activeBees.filter(
        (b) => b.state === "ACTIVE_EXTERNAL"
      );
      const recoveryBees = activeBees.filter(
        (b) => b.state === "QUARANTINED"
      );

      const newHitBoxes: Array<{
        id: string;
        name: string;
        x: number;
        y: number;
        pillCx: number;
        pillCy: number;
        left: number;
        right: number;
        top: number;
        bottom: number;
        isQueen?: boolean;
      }> = [];

      // 7A. Queen in Center Royal Cell
      const qHoverY = royalCy + 8 + Math.sin(tick * 1.6) * 2.5;
      const isQueenHovered = hoveredBeeRef.current === "queen";
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      drawPixelBee(ctx, qCx, qHoverY, {
        scale: 2.6,
        isQueen: true,
        state: "QUEEN",
        jitter: "thinking",
        wingFrame: Math.floor(tick * 8),
        selected: isQueenHovered,
      });
      ctx.restore();
      const qPill = drawMinimalBeeNamePill(
        ctx,
        qCx,
        qHoverY - 26,
        "Queen",
        "#D97706",
        { isQueen: true, hovered: isQueenHovered }
      );
      newHitBoxes.push({
        id: "queen",
        name: "Queen",
        x: qCx,
        y: qHoverY,
        pillCx: qCx,
        pillCy: qHoverY - 26,
        left: Math.min(qPill.left - 4, qCx - 24),
        right: Math.max(qPill.right + 4, qCx + 24),
        top: Math.min(qPill.top - 3, qHoverY - 32),
        bottom: Math.max(qPill.bottom + 3, qHoverY + 20),
        isQueen: true,
      });

      // Helper to position & draw bees cleanly inside a chamber box (responsive anti-overlap)
      const drawChamberBees = (
        list: PixelBeeActor[],
        boxLeft: number,
        boxRight: number,
        boxTop: number,
        boxBot: number,
        facingLeft: boolean,
        emptyHintLabel?: string
      ) => {
        const visible = list.slice(0, 4);
        const count = visible.length;
        const actualSpanW = Math.max(24, boxRight - boxLeft);
        const isNarrowChamber = actualSpanW < 150;
        const centerY = (boxTop + boxBot) / 2 + 2;

        if (count === 0) {
          if (emptyHintLabel && !isNarrowChamber) {
            const cx = (boxLeft + boxRight) / 2;
            ctx.save();
            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "rgba(120, 83, 28, 0.58)";
            ctx.fillText(emptyHintLabel, cx, centerY + 4);
            ctx.restore();
          }
          return;
        }

        visible.forEach((bee, idx) => {
          let bx = (boxLeft + boxRight) / 2;
          let by = centerY;
          let pillBelow = false;

          if (count === 1) {
            bx = (boxLeft + boxRight) / 2;
            by = centerY + 8 + Math.sin(tick * 1.4 + bee.phaseOffset) * 2.0;
            pillBelow = false;
          } else if (count === 2) {
            const xFracs = isNarrowChamber ? [0.22, 0.78] : [0.25, 0.75];
            bx = boxLeft + actualSpanW * xFracs[idx];
            by =
              centerY +
              (idx === 0 ? -7 : 7) +
              Math.sin(tick * 1.5 + idx + bee.phaseOffset) * 1.5;
            pillBelow = idx === 1;
          } else if (count === 3) {
            const xFracs = isNarrowChamber
              ? [0.20, 0.80, 0.50]
              : [0.22, 0.78, 0.50];
            const yOffsets = [-12, -12, 12];
            bx = boxLeft + actualSpanW * xFracs[idx];
            by =
              centerY +
              yOffsets[idx] +
              Math.sin(tick * 1.6 + idx + bee.phaseOffset) * 1.5;
            pillBelow = idx === 2;
          } else {
            const xFracs = isNarrowChamber
              ? [0.20, 0.80, 0.20, 0.80]
              : [0.22, 0.78, 0.22, 0.78];
            const yOffsets = [-12, -12, 12, 12];
            bx = boxLeft + actualSpanW * xFracs[idx];
            by =
              centerY +
              yOffsets[idx] +
              Math.sin(tick * 1.6 + idx + bee.phaseOffset) * 1.5;
            pillBelow = idx >= 2;
          }

          // Clamp horizontally so bee and pill stay strictly inside the chamber walls
          const edgePad = isNarrowChamber ? 8 : 20;
          const minBx = Math.min(boxLeft + edgePad, (boxLeft + boxRight) / 2);
          const maxBx = Math.max(boxRight - edgePad, (boxLeft + boxRight) / 2);
          bx = Math.max(minBx, Math.min(maxBx, bx));

          const isHovered =
            hoveredBeeRef.current === bee.id ||
            hoveredBeeRef.current === bee.name;

          const dotColor =
            bee.state === "INCUBATING"
              ? "#D97706"
              : bee.state === "SANDBOX_MATURING"
                ? "#0D9488"
                : bee.state === "STANDBY_READY"
                  ? "#0F766E"
                  : bee.state === "QUARANTINED"
                    ? "#C85A32"
                    : bee.jitter === "reading"
                      ? "#0284C7"
                      : "#15803D";

          ctx.save();
          ctx.imageSmoothingEnabled = false;
          drawPixelBee(ctx, bx, by, {
            scale: isNarrowChamber ? 1.85 : 2.15,
            state: bee.state,
            jitter: bee.jitter,
            wingFrame: Math.floor(
              tick * (bee.state === "QUARANTINED" ? 3 : 9) + idx
            ),
            carryingPollen: bee.carryingPollen,
            facingLeft,
            selected: isHovered,
          });
          ctx.restore();

          const pillOffsetY = pillBelow
            ? isNarrowChamber
              ? 17
              : 19
            : isNarrowChamber
              ? -17
              : -20;
          const pillCy = by + pillOffsetY;

          const pillBox = drawMinimalBeeNamePill(
            ctx,
            bx,
            pillCy,
            bee.name,
            dotColor,
            {
              hovered: isHovered,
              roleHint: bee.activeTaskBadge || bee.role,
              compact: isNarrowChamber,
            }
          );

          newHitBoxes.push({
            id: bee.id,
            name: bee.name,
            x: bx,
            y: by,
            pillCx: bx,
            pillCy,
            left: Math.min(pillBox.left - 3, bx - 16),
            right: Math.max(pillBox.right + 3, bx + 16),
            top: Math.min(pillBox.top - 3, by - 14),
            bottom: Math.max(pillBox.bottom + 3, by + 14),
          });
        });
      };

      // Draw bees in each of the 4 functional chambers (adaptive bounds for compact vs wide)
      const leftInnerPad = isCompact ? 8 : 66;
      const rightOuterPad = isCompact ? 8 : 70;
      const centerWallPad = isCompact ? 8 : 16;
      drawChamberBees(
        incubatorBees,
        cLeft + leftInnerPad,
        tlRightBotX - centerWallPad,
        cTop + 24,
        tlBotY - 8,
        false,
        "0 Scouts · Click to Incubate"
      );
      drawChamberBees(
        standbyBees,
        cLeft + leftInnerPad,
        tlRightBotX - centerWallPad,
        blTopY + 24,
        cBot - 8,
        false,
        "0 Scouts · Standby Pool"
      );
      drawChamberBees(
        swarmBees,
        trLeftBotX + centerWallPad,
        cRight - rightOuterPad,
        cTop + 24,
        tlBotY - 8,
        true,
        "0 Scouts · Field Swarm"
      );
      drawChamberBees(
        recoveryBees,
        trLeftBotX + centerWallPad,
        cRight - rightOuterPad,
        blTopY + 24,
        cBot - 8,
        true,
        "0 Scouts · Recovery"
      );

      hitBoxesRef.current = newHitBoxes;

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const findMatchingBeeHitbox = (mx: number, my: number) => {
    let best: (typeof hitBoxesRef.current)[number] | null = null;
    let bestDist = Infinity;
    for (const hb of hitBoxesRef.current) {
      if (
        mx >= hb.left &&
        mx <= hb.right &&
        my >= hb.top &&
        my <= hb.bottom
      ) {
        const dSprite = Math.hypot(mx - hb.x, my - hb.y);
        const dPill = Math.hypot(
          mx - (hb.pillCx ?? hb.x),
          my - (hb.pillCy ?? hb.y)
        );
        const d = Math.min(dSprite, dPill);
        if (d < bestDist) {
          bestDist = d;
          best = hb;
        }
      }
    }
    return best;
  };

  return (
    <div
      style={{
        width: "100%",
        height: 292,
        borderRadius: 14,
        overflow: "hidden",
        border: "1px solid rgba(217, 155, 56, 0.32)",
        background: "#FAF4E6",
      }}
    >
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          if (!canvasRef.current) return;
          const rect = canvasRef.current.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;

          const matchedBee = findMatchingBeeHitbox(mx, my);
          const foundBee = matchedBee ? matchedBee.id : null;
          hoveredBeeRef.current = foundBee;

          let foundChamber: ColonyChamberId | null = null;
          if (!foundBee) {
            for (const cb of chamberBoxesRef.current) {
              if (
                mx >= cb.left &&
                mx <= cb.right &&
                my >= cb.top &&
                my <= cb.bottom
              ) {
                foundChamber = cb.chamber;
                break;
              }
            }
          }
          hoveredChamberRef.current = foundChamber;
          canvasRef.current.style.cursor =
            foundBee || foundChamber ? "pointer" : "default";
        }}
        onMouseLeave={() => {
          hoveredBeeRef.current = null;
          hoveredChamberRef.current = null;
        }}
        onClick={(e) => {
          if (!canvasRef.current) return;
          const rect = canvasRef.current.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;

          // 1. Check Bee & Pill Hitboxes First (closest center wins on tight mobile viewports)
          const matchedBee = findMatchingBeeHitbox(mx, my);
          if (matchedBee) {
            e.stopPropagation();
            if (matchedBee.isQueen) {
              onSelectChamber?.("queen");
            } else {
              onSelectBee?.(matchedBee.id || matchedBee.name);
            }
            return;
          }

          // 2. Check Chamber Hitboxes (Incubator, Standby, Active Swarm, Recovery, Queen's Chamber)
          for (const cb of chamberBoxesRef.current) {
            if (
              mx >= cb.left &&
              mx <= cb.right &&
              my >= cb.top &&
              my <= cb.bottom
            ) {
              e.stopPropagation();
              onSelectChamber?.(cb.chamber);
              return;
            }
          }
        }}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          cursor: "default",
        }}
      />
    </div>
  );
};
