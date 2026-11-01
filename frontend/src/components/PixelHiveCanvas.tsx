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
  status: "descoberto" | "explorando";
  summary: string;
  magaluQuote: string;
  chatMessages?: FlowerChatTurn[];
}

export interface PixelBeeActor {
  id: string;
  name: string;
  role: string;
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
        curBees.forEach((bee, idx) => {
          const fl =
            curFlowers.find((f) => f.id === bee.flowerId) ?? curFlowers[0];
          const fx = (fl.x / 100) * W;
          const fy = (fl.y / 100) * H;

          let bx = fx;
          let by = fy - 18;
          let facingLeft = false;

          if (bee.state === "QUARANTINED" || bee.state === "STANDBY_READY") {
            // Pousada calma ao lado da Colmeia
            bx = hiveX + 20 + Math.sin(tick * 0.9 + idx) * 5;
            by = hiveY + 56 + Math.cos(tick * 1.1 + idx) * 3;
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

    for (const hb of hitboxesRef.current) {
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
          "identity-cpf": "#38bdf8",
          "delivery-pickup": "#a855f7",
          "order-tracking": "#fb7185",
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
   4. PALCO LIMPO DA ABELHA RAINHA (Mission Control — Sem Rastro/Sobreposição)
   ============================================================================ */
export const QueenBannerPixelCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
      const W = Math.max(320, Math.floor(rect.width));
      const H = Math.max(150, Math.floor(rect.height));

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;

      // 1. Limpar SEMPRE o frame inteiro com fundo âmbar suave da Colmeia Real
      ctx.fillStyle = "#faf5e8";
      ctx.fillRect(0, 0, W, H);

      // 2. Favos dourados discretos ao fundo
      ctx.strokeStyle = "rgba(217, 119, 6, 0.14)";
      ctx.lineWidth = 1;
      for (let gx = 16; gx < W - 16; gx += 28) {
        for (let gy = 16; gy < H - 16; gy += 28) {
          ctx.strokeRect(gx, gy, 20, 20);
        }
      }

      // Posição da Rainha à esquerda e duas abelhas bem espaçadas à direita
      const qx = W * 0.25;
      const qy = H * 0.58 + Math.sin(tick * 1.4) * 4;

      const mayaX = W * 0.76 + Math.cos(tick * 1.2) * 6;
      const mayaY = H * 0.34;

      const biaX = W * 0.76 + Math.sin(tick * 1.2) * 6;
      const biaY = H * 0.78;

      // Trilhas sutis ligando a Rainha às abelhas
      ctx.save();
      ctx.strokeStyle = "rgba(217, 119, 6, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -tick * 12;
      ctx.beginPath();
      ctx.moveTo(qx + 18, qy - 4);
      ctx.lineTo(mayaX - 18, mayaY);
      ctx.moveTo(qx + 18, qy + 4);
      ctx.lineTo(biaX - 18, biaY);
      ctx.stroke();
      ctx.restore();

      // Desenhar Rainha
      drawPixelBee(ctx, qx, qy, {
        scale: 3.0,
        isQueen: true,
        state: "QUEEN",
        jitter: "thinking",
        wingFrame: Math.floor(tick * 8),
      });
      drawPixelJitterTag(ctx, qx, qy, "Queen", "thinking", "QUEEN", tick);

      // Desenhar Maya (topo direito)
      drawPixelBee(ctx, mayaX, mayaY, {
        scale: 2.3,
        state: "ACTIVE_EXTERNAL",
        jitter: "reading",
        wingFrame: Math.floor(tick * 10),
        facingLeft: true,
      });
      drawPixelJitterTag(
        ctx,
        mayaX,
        mayaY - 1,
        "Maya",
        "reading",
        "ACTIVE_EXTERNAL",
        tick
      );

      // Desenhar Bia (base direita)
      drawPixelBee(ctx, biaX, biaY, {
        scale: 2.3,
        state: "ACTIVE_EXTERNAL",
        jitter: "composing",
        wingFrame: Math.floor(tick * 12),
        carryingPollen: true,
        facingLeft: true,
      });
      drawPixelJitterTag(
        ctx,
        biaX,
        biaY - 1,
        "Bia",
        "composing",
        "ACTIVE_EXTERNAL",
        tick + 1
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
        height: 156,
        borderRadius: 12,
        overflow: "hidden",
        border: "1px solid rgba(217, 119, 6, 0.24)",
        background: "#faf5e8",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
};
