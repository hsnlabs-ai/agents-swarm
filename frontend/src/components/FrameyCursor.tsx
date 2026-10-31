import React, { useEffect, useState } from "react";
import { QueenBannerPixelCanvas } from "./PixelHiveCanvas";

/**
 * Custom Biomimetic Honeycomb Mark in HyperFrames palette (Zero Emojis)
 */
export const HyperFramesMark: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <path
      d="M20 4L33 11.5V26.5L20 34L7 26.5V11.5L20 4Z"
      fill="#F5A126"
      fillOpacity="0.18"
      stroke="#F5A126"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path
      d="M20 10L27.8 14.5V23.5L20 28L12.2 23.5V14.5L20 10Z"
      fill="#007A53"
    />
    <circle cx="20" cy="19" r="3.2" fill="#FFFDF9" />
  </svg>
);

/**
 * Custom SVG Honeycomb Hive Icon (replaces honey pot emoji)
 */
export const HoneycombHiveGlyph: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <path
      d="M18 3L25 7V15L18 19L11 15V7L18 3Z"
      fill="#F5B82E"
      fillOpacity="0.28"
      stroke="#D98A00"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M11 15L18 19V27L11 31L4 27V19L11 15Z"
      fill="#F5B82E"
      fillOpacity="0.45"
      stroke="#D98A00"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M25 15L32 19V27L25 31L18 27V19L25 15Z"
      fill="#F5B82E"
      fillOpacity="0.65"
      stroke="#D98A00"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="18" cy="11" r="2.2" fill="#171615" />
  </svg>
);

export type FlowerVariant = "search" | "bag" | "identity" | "delivery" | "support";

/**
 * Custom Botanical Flower SVG for each stage of the @magazineluiza WhatsApp journey (Zero Emojis)
 */
export const BotanicalFlowerGlyph: React.FC<{
  size?: number;
  variant?: FlowerVariant;
  mapped?: boolean;
}> = ({ size = 26, variant = "search", mapped = false }) => {
  const petalColor = mapped ? "#3CE6AC" : "#F5B82E";
  const strokeColor = mapped ? "#007A53" : "#C67D0A";

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      {/* 6 Botanical Petals */}
      <circle
        cx="16"
        cy="7.5"
        r="4.5"
        fill={petalColor}
        fillOpacity="0.32"
        stroke={strokeColor}
        strokeWidth="1.4"
      />
      <circle
        cx="16"
        cy="24.5"
        r="4.5"
        fill={petalColor}
        fillOpacity="0.32"
        stroke={strokeColor}
        strokeWidth="1.4"
      />
      <circle
        cx="8.5"
        cy="11.5"
        r="4.5"
        fill={petalColor}
        fillOpacity="0.32"
        stroke={strokeColor}
        strokeWidth="1.4"
      />
      <circle
        cx="23.5"
        cy="20.5"
        r="4.5"
        fill={petalColor}
        fillOpacity="0.32"
        stroke={strokeColor}
        strokeWidth="1.4"
      />
      <circle
        cx="23.5"
        cy="11.5"
        r="4.5"
        fill={petalColor}
        fillOpacity="0.32"
        stroke={strokeColor}
        strokeWidth="1.4"
      />
      <circle
        cx="8.5"
        cy="20.5"
        r="4.5"
        fill={petalColor}
        fillOpacity="0.32"
        stroke={strokeColor}
        strokeWidth="1.4"
      />

      {/* Flower Core with Stage Symbol */}
      <circle
        cx="16"
        cy="16"
        r="6.2"
        fill="#FFFFFF"
        stroke={strokeColor}
        strokeWidth="1.6"
      />
      {variant === "search" && (
        <circle cx="16" cy="16" r="2.3" stroke="#171615" strokeWidth="1.5" />
      )}
      {variant === "bag" && (
        <rect
          x="13.5"
          y="13.5"
          width="5"
          height="5"
          rx="1"
          stroke="#171615"
          strokeWidth="1.5"
        />
      )}
      {variant === "identity" && (
        <path
          d="M16 13.5V18.5M13.5 16H18.5"
          stroke="#171615"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
      {variant === "delivery" && (
        <path
          d="M13.5 16L15.3 17.8L18.8 14.2"
          stroke="#007A53"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {variant === "support" && (
        <circle cx="16" cy="16" r="2.2" fill="#171615" />
      )}
    </svg>
  );
};

export type BeeMood = "focused" | "happy" | "sleepy" | "royal";

/**
 * Authentic Queen Bee SVG — larger royal body, golden crown, fluttering wings, warm stripes.
 */
export const QueenBeeGlyph: React.FC<{
  size?: number;
  className?: string;
}> = ({ size = 54, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 80 80"
    fill="none"
    aria-hidden="true"
    className={className}
    style={{
      overflow: "visible",
      filter: "drop-shadow(0 6px 14px rgba(23, 22, 21, 0.14))",
    }}
  >
    <g className="bee-wing-left">
      <ellipse
        cx="26"
        cy="30"
        rx="15"
        ry="9"
        transform="rotate(-28 26 30)"
        fill="#FFFFFF"
        fillOpacity="0.88"
        stroke="#3CE6AC"
        strokeWidth="2"
      />
    </g>
    <g className="bee-wing-right">
      <ellipse
        cx="54"
        cy="30"
        rx="15"
        ry="9"
        transform="rotate(28 54 30)"
        fill="#FFFFFF"
        fillOpacity="0.88"
        stroke="#3CE6AC"
        strokeWidth="2"
      />
    </g>

    <path d="M36 64L40 73L44 64Z" fill="#171615" />

    <ellipse
      cx="40"
      cy="44"
      rx="16"
      ry="21"
      fill="#F5B82E"
      stroke="#171615"
      strokeWidth="2.5"
    />
    <path
      d="M25.5 39C31 41.5 49 41.5 54.5 39"
      stroke="#171615"
      strokeWidth="4.2"
      strokeLinecap="round"
    />
    <path
      d="M25 47C31 49.5 49 49.5 55 47"
      stroke="#171615"
      strokeWidth="4.2"
      strokeLinecap="round"
    />
    <path
      d="M28 55C33 57 47 57 52 55"
      stroke="#171615"
      strokeWidth="3.8"
      strokeLinecap="round"
    />

    <circle
      cx="40"
      cy="25"
      r="11"
      fill="#171615"
      stroke="#FFFFFF"
      strokeWidth="2"
    />
    <circle cx="36" cy="24.5" r="2.1" fill="#FFFFFF" />
    <circle cx="44" cy="24.5" r="2.1" fill="#FFFFFF" />
    <path
      d="M37 28.5Q40 30.8 43 28.5"
      stroke="#F5B82E"
      strokeWidth="1.6"
      strokeLinecap="round"
    />

    <path
      d="M31 16L34 9L40 13.5L46 9L49 16H31Z"
      fill="#F5B82E"
      stroke="#171615"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="40" cy="8" r="2" fill="#3CE6AC" />
  </svg>
);

/**
 * Authentic Worker / Scout Bee SVG — agile striped bee with wings, antennae, and optional pollen basket.
 */
export const ScoutBeeGlyph: React.FC<{
  size?: number;
  mood?: BeeMood;
  carryingPollen?: boolean;
  className?: string;
}> = ({ size = 40, mood = "focused", carryingPollen = false, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 68 68"
    fill="none"
    aria-hidden="true"
    className={className}
    style={{
      overflow: "visible",
      filter: "drop-shadow(0 4px 10px rgba(23, 22, 21, 0.12))",
    }}
  >
    <g className="bee-wing-left">
      <ellipse
        cx="22"
        cy="26"
        rx="12"
        ry="7"
        transform="rotate(-24 22 26)"
        fill="#FFFFFF"
        fillOpacity="0.92"
        stroke="#CBD5E1"
        strokeWidth="1.6"
      />
    </g>
    <g className="bee-wing-right">
      <ellipse
        cx="46"
        cy="26"
        rx="12"
        ry="7"
        transform="rotate(24 46 26)"
        fill="#FFFFFF"
        fillOpacity="0.92"
        stroke="#CBD5E1"
        strokeWidth="1.6"
      />
    </g>

    <path
      d="M30 14C28 9 24 8 22 9M38 14C40 9 44 8 46 9"
      stroke="#171615"
      strokeWidth="1.8"
      strokeLinecap="round"
    />

    <path d="M31 53L34 60L37 53Z" fill="#171615" />

    <ellipse
      cx="34"
      cy="37"
      rx="13"
      ry="16.5"
      fill={mood === "sleepy" ? "#E2D9C8" : "#F5B82E"}
      stroke="#171615"
      strokeWidth="2.2"
    />
    <path
      d="M22 33C27 35 41 35 46 33"
      stroke="#171615"
      strokeWidth="3.6"
      strokeLinecap="round"
    />
    <path
      d="M22.5 40.5C27 42.5 41 42.5 45.5 40.5"
      stroke="#171615"
      strokeWidth="3.6"
      strokeLinecap="round"
    />
    <path
      d="M25 47.5C29 49 39 49 43 47.5"
      stroke="#171615"
      strokeWidth="3.2"
      strokeLinecap="round"
    />

    {carryingPollen && (
      <>
        <circle
          cx="21"
          cy="41"
          r="4.5"
          fill="#3CE6AC"
          stroke="#171615"
          strokeWidth="1.5"
        />
        <circle
          cx="47"
          cy="41"
          r="4.5"
          fill="#3CE6AC"
          stroke="#171615"
          strokeWidth="1.5"
        />
      </>
    )}

    <circle
      cx="34"
      cy="21"
      r="9"
      fill="#171615"
      stroke="#FFFFFF"
      strokeWidth="1.6"
    />
    {mood === "sleepy" ? (
      <path
        d="M29.5 21Q31 22.8 32.5 21M35.5 21Q37 22.8 38.5 21"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    ) : (
      <>
        <circle cx="31" cy="20.5" r="1.8" fill="#FFFFFF" />
        <circle cx="37" cy="20.5" r="1.8" fill="#FFFFFF" />
      </>
    )}
  </svg>
);

export const FrameyGlyph: React.FC<{
  size?: number;
  color?: string;
  eyes?: string;
  className?: string;
}> = ({ size = 40, eyes, className }) => (
  <ScoutBeeGlyph
    size={size}
    mood={eyes === "sleepy" ? "sleepy" : "focused"}
    className={className}
  />
);

const ARC = { handle: 0.3, size: 0.16, flow: 0.15 };

function cubicPoint(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
) {
  const u = 1 - t;
  return {
    x:
      u * u * u * p0.x +
      3 * u * u * t * p1.x +
      3 * u * t * t * p2.x +
      t * t * t * p3.x,
    y:
      u * u * u * p0.y +
      3 * u * u * t * p1.y +
      3 * u * t * t * p2.y +
      t * t * t * p3.y,
  };
}

export function evaluateArc(
  from: { x: number; y: number },
  to: { x: number; y: number },
  rawT: number,
  curveSign = 1
) {
  const t = Math.min(Math.max(rawT, 0), 1);
  const s = t * t * t * (10 + t * (-15 + 6 * t));
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const distance = Math.hypot(dx, dy);
  if (distance < 0.5) return { x: to.x, y: to.y, leanDeg: 0 };
  const [tx, ty] = [dx / distance, dy / distance];
  const [nx, ny] = [-ty * curveSign, tx * curveSign];
  const offset = distance * ARC.size;
  const p1 = {
    x: from.x + dx * ARC.handle + nx * offset,
    y: from.y + dy * ARC.handle + ny * offset,
  };
  const p2 = {
    x: from.x + dx * (1 - ARC.handle + ARC.flow) + nx * offset * 0.5,
    y: from.y + dy * (1 - ARC.handle + ARC.flow) + ny * offset * 0.5,
  };
  const pt = cubicPoint(from, p1, p2, to, s);
  const leanDeg = Math.sin(Math.PI * t) * (dx >= 0 ? 12 : -12);
  return { x: pt.x, y: pt.y, leanDeg };
}

interface QueenWaypoint {
  x: number;
  y: number;
  statusText: string;
}

const QUEEN_WAYPOINTS: QueenWaypoint[] = [
  {
    x: 64,
    y: 48,
    statusText: "Bia validando regras de desconto no carrinho",
  },
  {
    x: 76,
    y: 34,
    statusText: "Maya mapeando as etapas iniciais da conversa",
  },
  {
    x: 56,
    y: 58,
    statusText: "Luna verificando a etapa de identificação",
  },
];

/**
 * Clean Queen Bee Live Stage
 */
export const ComputerUseBanner: React.FC<{
  activeScoutsCount: number;
  mappedCount: number;
  onPrimaryClick: () => void;
}> = ({ activeScoutsCount, mappedCount, onPrimaryClick }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [queenPos, setQueenPos] = useState({ x: 64, y: 48, leanDeg: 0 });
  const [pulsing, setPulsing] = useState(false);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const duration = 3600;
    const len = QUEEN_WAYPOINTS.length;

    const loop = (now: number) => {
      const elapsed = Math.max(0, now - start);
      const cycle = ((Math.floor(elapsed / duration) % len) + len) % len;
      const prevCycle = (cycle + len - 1) % len;
      const localT = (elapsed % duration) / duration;

      setStepIdx(cycle);
      const fromWp = QUEEN_WAYPOINTS[prevCycle] ?? QUEEN_WAYPOINTS[0];
      const toWp = QUEEN_WAYPOINTS[cycle] ?? QUEEN_WAYPOINTS[0];

      const glideT = Math.min(localT / 0.45, 1);
      const pos = evaluateArc(fromWp, toWp, glideT);
      setQueenPos(pos);
      setPulsing(localT > 0.46 && localT < 0.78);

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const currentWp = QUEEN_WAYPOINTS[stepIdx] ?? QUEEN_WAYPOINTS[0];

  return (
    <div
      className="hf-banner-card"
      onClick={onPrimaryClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPrimaryClick();
        }
      }}
      aria-label="Ver abelhas trabalhando no Jardim"
    >
      <div className="hf-banner-left">
        <span className="hf-eyebrow-pill">Abelha Rainha · Supervisão em Tempo Real</span>
        <h2
          className="hf-banner-heading"
          style={{
            fontSize: "clamp(22px, 2.3vw, 30px)",
            textTransform: "none",
            letterSpacing: "-0.03em",
          }}
        >
          Coordenando o enxame em campo
        </h2>
        <p className="hf-banner-sub">
          A Rainha distribui cada abelha para uma etapa diferente da conversa, evitando perguntas repetidas.
        </p>

        <div className="hf-banner-steps" aria-hidden="true">
          {QUEEN_WAYPOINTS.map((_, idx) => (
            <span
              key={idx}
              className={`hf-banner-step-bar ${idx === stepIdx ? "is-active" : ""}`}
            />
          ))}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          gap: 10,
          flex: 1,
          minWidth: 270,
        }}
      >
        <div className="hf-banner-receipts" aria-hidden="true" style={{ flexDirection: "row" }}>
          <div className="hf-receipt-pill">
            <span className="hf-live-dot" />
            <strong>{activeScoutsCount} abelhas em missão</strong>
          </div>
          <div className="hf-receipt-pill is-secondary">
            <strong>{mappedCount} etapas descobertas</strong>
          </div>
        </div>

        <QueenBannerPixelCanvas />
      </div>
    </div>
  );
};
