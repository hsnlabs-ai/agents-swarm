import React, { useEffect, useRef } from "react";
import type { ScoutState } from "../types/hive";

export type HumanJitterPhase = "reading" | "thinking" | "composing" | "idle";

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

  // Halo de seleção
  if (opts.selected) {
    ctx.fillStyle = "rgba(0, 122, 83, 0.14)";
    ctx.beginPath();
    ctx.arc(0, 0, s * 8.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#007a53";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Casulo hexagonal âmbar se INCUBATING
  if (opts.state === "INCUBATING") {
    ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(ang) * (s * 6.4);
      const hy = Math.sin(ang) * (s * 6.4);
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Cúpula terracota tracejada se QUARANTINED
  if (opts.state === "QUARANTINED") {
    ctx.fillStyle = "rgba(200, 75, 49, 0.12)";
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

  // Sombra pixelada no solo
  ctx.fillStyle = "rgba(29, 28, 27, 0.13)";
  ctx.fillRect(-4 * s, 5.2 * s, 8 * s, 1.4 * s);

  // Asas pixeladas com batida variável
  const wingLift = opts.wingFrame % 2 === 0 ? -1.1 * s : 0;
  ctx.fillStyle =
    opts.state === "QUARANTINED"
      ? "rgba(225, 218, 210, 0.78)"
      : "rgba(255, 255, 255, 0.94)";
  ctx.fillRect(-3 * s, -5 * s + wingLift, 3 * s, 3 * s);
  ctx.fillRect(0.5 * s, -4.5 * s + wingLift, 2.5 * s, 2.5 * s);
  ctx.strokeStyle = "#1d1c1b";
  ctx.lineWidth = 1;
  ctx.strokeRect(-3 * s, -5 * s + wingLift, 3 * s, 3 * s);

  // Coroa real em Pixel Art para a Rainha
  if (opts.isQueen) {
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(0.8 * s, -5.2 * s, 3.2 * s, 2 * s);
    ctx.fillRect(0.8 * s, -6.2 * s, 1 * s, 1 * s);
    ctx.fillRect(2.0 * s, -6.5 * s, 1 * s, 1.3 * s);
    ctx.fillRect(3.0 * s, -6.2 * s, 1 * s, 1 * s);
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
    ctx.fillStyle = "#10b981";
    ctx.fillRect(-2.2 * s, 2.5 * s, 2.2 * s, 2 * s);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(-1.6 * s, 3 * s, 1.1 * s, 1.1 * s);
  }

  ctx.restore();
}

/**
 * Desenha a Colmeia Hexagonal em Pixel Art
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

  // Halo suave da Colmeia
  const pulseR = 32 + Math.sin(tick * 2) * 3;
  ctx.fillStyle = "rgba(245, 158, 11, 0.12)";
  ctx.beginPath();
  ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
  ctx.fill();

  // Domo escalonado em Pixel Art (estilo colmeia clássica)
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(-5 * s, -6 * s, 10 * s, 2.5 * s);
  ctx.fillRect(-7 * s, -3.5 * s, 14 * s, 3 * s);
  ctx.fillRect(-8 * s, -0.5 * s, 16 * s, 3 * s);
  ctx.fillRect(-7 * s, 2.5 * s, 14 * s, 3 * s);

  // Listras de sombra do favo
  ctx.fillStyle = "#d97706";
  ctx.fillRect(-7 * s, -1 * s, 14 * s, 0.8 * s);
  ctx.fillRect(-7 * s, 2 * s, 14 * s, 0.8 * s);

  // Portão escuro de entrada/saída das abelhas
  ctx.fillStyle = "#1d1c1b";
  ctx.fillRect(-2.2 * s, 1.2 * s, 4.4 * s, 4.3 * s);

  // Contorno pixelado
  ctx.strokeStyle = "#1d1c1b";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-8 * s, -6 * s, 16 * s, 11.5 * s);

  // Placa da Colmeia
  ctx.font = "700 11px 'TT Norms Pro', sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(29, 28, 27, 0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-48, 24, 96, 28, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1d1c1b";
  ctx.textAlign = "center";
  ctx.fillText("Colmeia", 0, 36);
  ctx.font = "400 9.5px 'TT Norms Pro', sans-serif";
  ctx.fillStyle = "#62605d";
  ctx.fillText("Base da Rainha", 0, 48);

  ctx.restore();
}

/**
 * Desenha uma Flor Botânica em Pixel Art com pétalas e partículas de pólen
 */
export function drawPixelFlowerNode(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  opts: {
    mapped: boolean;
    label: string;
    subtitle: string;
    variant: "search" | "bag" | "identity" | "delivery" | "support";
    pulse: number;
    selected?: boolean;
  }
) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));

  const s = 3.2;
  const palette: Record<string, string> = {
    search: "#10b981",
    bag: "#f59e0b",
    identity: "#0284c7",
    delivery: "#007a53",
    support: "#8b5cf6",
  };
  const petalColor = opts.mapped ? palette[opts.variant] ?? "#10b981" : "#a8a29e";

  if (opts.selected) {
    ctx.fillStyle = "rgba(0, 122, 83, 0.11)";
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Caule e folhas em Pixel Art
  ctx.fillStyle = "#15803d";
  ctx.fillRect(-0.6 * s, 2 * s, 1.2 * s, 5 * s);
  ctx.fillRect(-2.8 * s, 3.8 * s, 2.2 * s, 1.1 * s);
  ctx.fillRect(0.6 * s, 3.2 * s, 2.2 * s, 1.1 * s);

  // Oscilação orgânica das pétalas
  const sway = Math.sin(opts.pulse * 2.2) * 1.2;

  ctx.fillStyle = petalColor;
  ctx.fillRect(-3.2 * s + sway * 0.3, -1.6 * s, 6.4 * s, 3.2 * s);
  ctx.fillRect(-1.6 * s + sway * 0.3, -3.2 * s, 3.2 * s, 6.4 * s);

  // Miolo dourado pixelado
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(-1.1 * s + sway * 0.3, -1.1 * s, 2.2 * s, 2.2 * s);
  ctx.strokeStyle = "#1d1c1b";
  ctx.lineWidth = 1;
  ctx.strokeRect(-1.1 * s + sway * 0.3, -1.1 * s, 2.2 * s, 2.2 * s);

  // Partículas de pólen flutuando acima da flor descoberta
  if (opts.mapped) {
    const py = -14 - ((opts.pulse * 8) % 10);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(-6 + Math.sin(opts.pulse * 3) * 4, py, 3, 3);
    ctx.fillStyle = "#10b981";
    ctx.fillRect(5 + Math.cos(opts.pulse * 2.5) * 4, py - 3, 3, 3);
  }

  // Etiqueta limpa abaixo da flor
  ctx.font = "700 11.5px 'TT Norms Pro', sans-serif";
  const w = Math.max(ctx.measureText(opts.label).width, ctx.measureText(opts.subtitle).width * 0.88, 118) + 18;
  ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
  ctx.strokeStyle = opts.mapped
    ? "rgba(0, 122, 83, 0.38)"
    : "rgba(29, 28, 27, 0.15)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-w / 2, 21, w, 34, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1d1c1b";
  ctx.textAlign = "center";
  ctx.fillText(opts.label, 0, 35);

  ctx.font = "400 10px 'TT Norms Pro', sans-serif";
  ctx.fillStyle = "#62605d";
  ctx.fillText(opts.subtitle, 0, 48);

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
  ctx.translate(Math.round(cx), Math.round(cy - 27));

  let actionLabel = customAction ?? "";
  let dotColor = "#007a53";

  if (!customAction) {
    if (state === "QUEEN") {
      actionLabel = "COORDENANDO";
      dotColor = "#d97706";
    } else if (state === "QUARANTINED") {
      actionLabel = "PAUSA TÉRMICA";
      dotColor = "#c84b31";
    } else if (state === "INCUBATING") {
      actionLabel = "NO CASULO";
      dotColor = "#d97706";
    } else if (state === "STANDBY_READY") {
      actionLabel = "PRONTA NO FAVO";
      dotColor = "#007a53";
    } else if (jitter === "reading") {
      actionLabel = "LENDO";
      dotColor = "#0284c7";
    } else if (jitter === "thinking") {
      const dots = ".".repeat((Math.floor(tick * 3) % 3) + 1);
      actionLabel = `PENSANDO${dots}`;
      dotColor = "#d97706";
    } else if (jitter === "composing") {
      const cursor = Math.floor(tick * 4) % 2 === 0 ? "▋" : "";
      actionLabel = `DIGITANDO${cursor}`;
      dotColor = "#007a53";
    } else {
      actionLabel = "EM VOO";
    }
  } else {
    if (jitter === "reading") dotColor = "#0284c7";
    else if (jitter === "thinking") dotColor = "#d97706";
    else dotColor = "#007a53";
  }

  const fullText = `${beeName} · ${actionLabel}`;
  ctx.font = "600 10.5px 'TT Norms Pro', sans-serif";
  const w = ctx.measureText(fullText).width + 22;
  const h = 20;

  ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
  ctx.strokeStyle = "rgba(29, 28, 27, 0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h, w, h, 6);
  ctx.fill();
  ctx.stroke();

  // Quadrado pixelado colorido de estado
  ctx.fillStyle = dotColor;
  ctx.fillRect(-w / 2 + 7, -h + 7, 6, 6);

  ctx.fillStyle = "#1d1c1b";
  ctx.textAlign = "left";
  ctx.fillText(fullText, -w / 2 + 17, -6);

  ctx.restore();
}

/* ============================================================================
   1. PALCO PIXEL ART DO JARDIM (Jardim em Missão + Jardim de Aquecimento)
   ============================================================================ */
export const GardenInteractivePixelCanvas: React.FC<{
  mode: "missao" | "treino";
  flowers: PixelGardenFlower[];
  bees: PixelBeeActor[];
  selectedBeeId: string;
  onSelectBee: (beeId: string) => void;
}> = ({ mode, flowers, bees, selectedBeeId, onSelectBee }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitboxesRef = useRef<
    Array<{ beeId: string; x: number; y: number; r: number }>
  >([]);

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
      const W = Math.max(640, Math.floor(rect.width));
      const H = Math.max(410, Math.floor(rect.height));

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      // Fundo botânico suave com matriz pixelada de 16px
      ctx.fillStyle = "#f4f2ee";
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "rgba(0, 122, 83, 0.075)";
      for (let gx = 14; gx < W; gx += 16) {
        for (let gy = 14; gy < H; gy += 16) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      const hiveX = W * 0.11;
      const hiveY = H * 0.5;

      const hitboxes: Array<{ beeId: string; x: number; y: number; r: number }> =
        [];

      if (mode === "missao") {
        // 1. Trilhas animadas de voo entre a Colmeia e as 5 Flores
        flowers.forEach((fl) => {
          const fx = (fl.x / 100) * W;
          const fy = (fl.y / 100) * H;
          ctx.save();
          ctx.strokeStyle =
            fl.status === "descoberto"
              ? "rgba(0, 122, 83, 0.24)"
              : "rgba(217, 119, 6, 0.22)";
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 6]);
          ctx.lineDashOffset = -tick * 16;
          ctx.beginPath();
          ctx.moveTo(hiveX + 26, hiveY);
          const ctrlX = (hiveX + fx) * 0.5;
          const ctrlY = (hiveY + fy) * 0.5 - 24;
          ctx.quadraticCurveTo(ctrlX, ctrlY, fx, fy);
          ctx.stroke();
          ctx.restore();
        });

        // 2. Desenhar Colmeia à esquerda
        drawPixelHiveBase(ctx, hiveX, hiveY, tick);

        // 3. Desenhar as 5 Flores em Pixel Art
        flowers.forEach((fl, idx) => {
          const fx = (fl.x / 100) * W;
          const fy = (fl.y / 100) * H;
          const beeOnFlower = bees.find((b) => b.flowerId === fl.id);
          drawPixelFlowerNode(ctx, fx, fy, {
            mapped: fl.status === "descoberto",
            label: fl.name,
            subtitle: fl.subtitle,
            variant: fl.variant,
            pulse: tick + idx * 0.8,
            selected: beeOnFlower?.id === selectedBeeId,
          });
          if (beeOnFlower) {
            hitboxes.push({ beeId: beeOnFlower.id, x: fx, y: fy, r: 34 });
          }
        });

        // 4. Desenhar cada Abelha com voo fluido independente e tag Human Jitter
        bees.forEach((bee, idx) => {
          const fl =
            flowers.find((f) => f.id === bee.flowerId) ?? flowers[0];
          const fx = (fl.x / 100) * W;
          const fy = (fl.y / 100) * H;

          let bx = fx;
          let by = fy - 24;
          let facingLeft = false;

          if (bee.state === "QUARANTINED" || bee.state === "STANDBY_READY") {
            // Na Colmeia descansando / pronta
            bx = hiveX + 18 + Math.sin(tick * 1.2 + idx) * 6;
            by = hiveY + 62 + Math.cos(tick * 1.5 + idx) * 4;
          } else if (bee.carryingPollen) {
            // Ciclo de retorno trazendo descoberta (pólen) da flor para a Colmeia
            const cycle = (Math.sin(tick * 1.15 + bee.phaseOffset) + 1) / 2;
            const arcLift = Math.sin(cycle * Math.PI) * 32;
            bx = fx * (1 - cycle * 0.78) + (hiveX + 34) * (cycle * 0.78);
            by = fy * (1 - cycle * 0.78) + hiveY * (cycle * 0.78) - arcLift;
            facingLeft = Math.cos(tick * 1.15 + bee.phaseOffset) > 0;
          } else if (idx % 2 === 0) {
            // Pairando e inspecionando as pétalas da flor
            const orbit = tick * 1.6 + bee.phaseOffset;
            bx = fx + Math.cos(orbit) * 28;
            by = fy - 18 + Math.sin(orbit * 2) * 9;
            facingLeft = Math.sin(orbit) > 0;
          } else {
            // Voando da Colmeia em direção à flor
            const outCycle = ((tick * 0.22 + bee.phaseOffset) % 1);
            const ease = outCycle < 0.65 ? outCycle / 0.65 : 1;
            const arcLift = Math.sin(ease * Math.PI) * 26;
            bx =
              (hiveX + 34) * (1 - ease) +
              (fx - 22 + Math.sin(tick * 2) * 8) * ease;
            by = hiveY * (1 - ease) + (fy - 16) * ease - arcLift;
            facingLeft = false;
          }

          const wingSpeed =
            bee.state === "QUARANTINED"
              ? 2
              : bee.jitter === "composing"
                ? 16
                : 9;

          drawPixelBee(ctx, bx, by, {
            scale: 3.1,
            state: bee.state,
            jitter: bee.jitter,
            wingFrame: Math.floor(tick * wingSpeed + idx),
            carryingPollen: bee.carryingPollen,
            facingLeft,
            selected: bee.id === selectedBeeId,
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
        // MODO 2: JARDIM DE AQUECIMENTO (Conversa natural entre pares de abelhas)
        drawPixelHiveBase(ctx, hiveX, hiveY, tick);

        const circles = [
          {
            cx: W * 0.42,
            cy: H * 0.38,
            title: "Roda de Conversa 01 · Texto e Contexto",
            sub: "Troca de mensagens cotidianas em ritmo humano",
          },
          {
            cx: W * 0.76,
            cy: H * 0.38,
            title: "Roda de Conversa 02 · Áudio Natural",
            sub: "Envio e escuta de notas de voz curtas entre abelhas",
          },
          {
            cx: W * 0.59,
            cy: H * 0.74,
            title: "Roda de Conversa 03 · Figurinhas e Pausa",
            sub: "Construindo histórico saudável antes de ir a campo",
          },
        ];

        circles.forEach((c, cIdx) => {
          // Canteiro circular de aquecimento P2P
          ctx.save();
          ctx.fillStyle = "rgba(16, 185, 129, 0.07)";
          ctx.strokeStyle = "rgba(0, 122, 83, 0.28)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.arc(c.cx, c.cy, 54, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);

          // Ondas sonoras/mensagens concêntricas
          const waveR = 12 + (((tick + cIdx * 0.7) * 20) % 38);
          ctx.strokeStyle = "rgba(16, 185, 129, 0.32)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(c.cx, c.cy, waveR, 0, Math.PI * 2);
          ctx.stroke();

          drawPixelFlowerNode(ctx, c.cx, c.cy - 6, {
            mapped: true,
            label: c.title,
            subtitle: c.sub,
            variant: cIdx === 0 ? "search" : cIdx === 1 ? "bag" : "delivery",
            pulse: tick + cIdx,
          });
          ctx.restore();
        });

        bees.forEach((bee, idx) => {
          const c = circles[idx % circles.length] ?? circles[0];
          const side = idx % 2 === 0 ? -1 : 1;
          const bx =
            c.cx + side * 46 + Math.sin(tick * 1.5 + idx) * 6;
          const by =
            c.cy - 18 + Math.cos(tick * 2.0 + idx) * 7;

          drawPixelBee(ctx, bx, by, {
            scale: 3.0,
            state: "SANDBOX_MATURING",
            jitter: bee.jitter,
            wingFrame: Math.floor(tick * 11 + idx),
            carryingPollen: idx % 2 === 0,
            facingLeft: side > 0,
            selected: bee.id === selectedBeeId,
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
  }, [mode, flowers, bees, selectedBeeId]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    for (const hb of hitboxesRef.current) {
      if (Math.hypot(x - hb.x, y - hb.y) <= hb.r) {
        onSelectBee(hb.beeId);
        return;
      }
    }
  };

  return (
    <div className="hf-garden-canvas" style={{ padding: 0, overflow: "hidden" }}>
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
   2. MINI-HABITAT PIXEL ART PARA CADA ABELHA (Tela "Suas Abelhas")
   ============================================================================ */
export const BeeHabitatMiniCanvas: React.FC<{
  bee: PixelBeeActor;
}> = ({ bee }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();

    const render = (now: number) => {
      const tick = (now - start) / 1000 + bee.phaseOffset;
      const dpr = window.devicePixelRatio || 1;
      const W = 260;
      const H = 92;

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      // Fundo suave da câmara
      ctx.fillStyle = "#f5f3ef";
      ctx.fillRect(0, 0, W, H);

      // Pontilhado pixel-art
      ctx.fillStyle = "rgba(29, 28, 27, 0.06)";
      for (let gx = 10; gx < W; gx += 14) {
        for (let gy = 10; gy < H; gy += 14) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      // Desenhar mini-estação à direita conforme o estado
      if (bee.state === "ACTIVE_EXTERNAL") {
        // Mini flor pixelada
        ctx.fillStyle = "#15803d";
        ctx.fillRect(W - 48, 52, 3, 18);
        ctx.fillStyle = "#10b981";
        ctx.fillRect(W - 55, 44, 17, 8);
        ctx.fillRect(W - 50, 39, 8, 17);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(W - 49, 45, 6, 6);
      } else if (bee.state === "SANDBOX_MATURING") {
        // Ondas de conversa P2P
        const r = 10 + ((tick * 14) % 18);
        ctx.strokeStyle = "rgba(16, 185, 129, 0.4)";
        ctx.beginPath();
        ctx.arc(W - 52, 52, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Favos dourados da Colmeia
        ctx.strokeStyle = "rgba(217, 119, 6, 0.35)";
        ctx.strokeRect(W - 60, 40, 16, 16);
        ctx.strokeRect(W - 42, 48, 16, 16);
      }

      const bx =
        bee.state === "QUARANTINED" || bee.state === "INCUBATING"
          ? W * 0.44
          : W * 0.42 + Math.sin(tick * 1.8) * 18;
      const by =
        bee.state === "QUARANTINED"
          ? 58
          : 54 + Math.cos(tick * 2.3) * 5;

      const wingSpeed =
        bee.state === "QUARANTINED" || bee.state === "INCUBATING"
          ? 2
          : bee.jitter === "composing"
            ? 16
            : 9;

      drawPixelBee(ctx, bx, by, {
        scale: 2.6,
        state: bee.state,
        jitter: bee.jitter,
        wingFrame: Math.floor(tick * wingSpeed),
        carryingPollen: bee.carryingPollen,
        facingLeft: Math.cos(tick * 1.8) < 0,
      });

      drawPixelJitterTag(
        ctx,
        bx,
        by - 2,
        bee.name,
        bee.jitter,
        bee.state,
        tick
      );

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [bee]);

  return (
    <div
      style={{
        width: "100%",
        height: 92,
        borderRadius: 10,
        overflow: "hidden",
        border: "1px solid var(--line)",
        background: "#f5f3ef",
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
   3. MINI-CENA PIXEL ART DE ETAPA DESCOBERTA (Tela "Mapa da Jornada")
   ============================================================================ */
export const FlowerStepMiniCanvas: React.FC<{
  flower: PixelGardenFlower;
  beeName: string;
}> = ({ flower, beeName }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();

    const render = (now: number) => {
      const tick = (now - start) / 1000 + flower.stepNumber;
      const dpr = window.devicePixelRatio || 1;
      const W = 280;
      const H = 76;

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      ctx.fillStyle = "#f5f3ef";
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "rgba(0, 122, 83, 0.06)";
      for (let gx = 10; gx < W; gx += 14) {
        for (let gy = 10; gy < H; gy += 14) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      // Flor pixelada à direita
      const fx = W - 52;
      const fy = 42;
      ctx.fillStyle = "#15803d";
      ctx.fillRect(fx - 2, fy + 6, 4, 18);
      ctx.fillStyle = flower.status === "descoberto" ? "#10b981" : "#f59e0b";
      ctx.fillRect(fx - 10, fy - 4, 20, 10);
      ctx.fillRect(fx - 5, fy - 9, 10, 20);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(fx - 4, fy - 3, 8, 8);

      // Abelha coletando pólen na etapa
      const bx = W * 0.38 + Math.sin(tick * 1.6) * 16;
      const by = 46 + Math.cos(tick * 2.2) * 4;

      drawPixelBee(ctx, bx, by, {
        scale: 2.4,
        state: "ACTIVE_EXTERNAL",
        jitter: flower.status === "descoberto" ? "composing" : "reading",
        wingFrame: Math.floor(tick * 11),
        carryingPollen: flower.status === "descoberto",
      });

      drawPixelJitterTag(
        ctx,
        bx,
        by - 1,
        beeName,
        flower.status === "descoberto" ? "composing" : "reading",
        "ACTIVE_EXTERNAL",
        tick,
        flower.status === "descoberto" ? "ETAPA VALIDADA" : "VERIFICANDO"
      );

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [flower, beeName]);

  return (
    <div
      style={{
        width: "100%",
        height: 76,
        borderRadius: 10,
        overflow: "hidden",
        border: "1px solid var(--line)",
        background: "#f5f3ef",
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
   4. PALCO PIXEL ART DE SUPERVISÃO DA RAINHA (Banner da "Sala da Rainha")
   ============================================================================ */
export const QueenBannerPixelCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
      const W = Math.max(280, Math.floor(rect.width));
      const H = Math.max(170, Math.floor(rect.height));

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      // Grade pixelada sutil no lado direito do banner
      ctx.fillStyle = "rgba(29, 28, 27, 0.055)";
      for (let gx = 12; gx < W; gx += 16) {
        for (let gy = 12; gy < H; gy += 16) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      const qx = W * 0.34 + Math.sin(tick * 1.3) * 14;
      const qy = H * 0.54 + Math.cos(tick * 1.8) * 7;

      const scouts = [
        {
          name: "Maya",
          x: W * 0.78 + Math.cos(tick * 1.7) * 8,
          y: H * 0.28 + Math.sin(tick * 2.1) * 4,
          jitter: "reading" as const,
        },
        {
          name: "Bia",
          x: W * 0.76 + Math.sin(tick * 1.5) * 10,
          y: H * 0.72 + Math.cos(tick * 1.9) * 5,
          jitter: "composing" as const,
        },
      ];

      // Linhas pontilhadas de comando entre a Rainha e as abelhas em campo
      scouts.forEach((sc, idx) => {
        ctx.save();
        ctx.strokeStyle =
          idx === 0 ? "rgba(2, 132, 199, 0.28)" : "rgba(0, 122, 83, 0.32)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 5]);
        ctx.lineDashOffset = -tick * 18;
        ctx.beginPath();
        ctx.moveTo(qx + 14, qy);
        ctx.lineTo(sc.x - 14, sc.y);
        ctx.stroke();
        ctx.restore();
      });

      // Desenhar Rainha em Pixel Art
      drawPixelBee(ctx, qx, qy, {
        scale: 3.3,
        isQueen: true,
        state: "QUEEN",
        jitter: "thinking",
        wingFrame: Math.floor(tick * 10),
      });

      drawPixelJitterTag(ctx, qx, qy, "Rainha", "thinking", "QUEEN", tick);

      // Desenhar Scouts recebendo coordenação
      scouts.forEach((sc, idx) => {
        drawPixelBee(ctx, sc.x, sc.y, {
          scale: 2.5,
          state: "ACTIVE_EXTERNAL",
          jitter: sc.jitter,
          wingFrame: Math.floor(tick * 14 + idx),
          carryingPollen: idx === 1,
          facingLeft: true,
        });
        drawPixelJitterTag(
          ctx,
          sc.x,
          sc.y - 2,
          sc.name,
          sc.jitter,
          "ACTIVE_EXTERNAL",
          tick + idx
        );
      });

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
        minWidth: 260,
        height: 158,
        borderRadius: 12,
        overflow: "hidden",
        border: "1px solid rgba(29, 28, 27, 0.08)",
        background: "#f5f3ef",
        flexShrink: 0,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
};

