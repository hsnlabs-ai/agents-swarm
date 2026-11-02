import React from "react";
import type { ScoutState } from "../types/hive";
import {
  QueenBannerPixelCanvas,
  type ColonyChamberId,
  type HumanJitterPhase,
  type PixelBeeActor,
} from "./PixelHiveCanvas";

/**
 * Official Agents Swarm Brand Mark — Sky Blue (#52B4FD) Square with Origami Scout Bee
 * Dual-Track: renders the crisp isolated origami bee asset over the canonical #52B4FD badge,
 * with a clean low-poly faceted SVG fallback.
 */
export const HyperFramesMark: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <span
    style={{
      width: size,
      height: size,
      borderRadius: Math.max(4, Math.round(size * 0.22)),
      background: "#52B4FD",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "0 2px 6px rgba(82, 180, 253, 0.32), inset 0 0 0 1px rgba(255, 255, 255, 0.28)",
      flexShrink: 0,
      overflow: "hidden",
    }}
    aria-hidden="true"
  >
    <img
      src="/brand/origami-bee-clean.png"
      alt=""
      width={Math.round(size * 0.82)}
      height={Math.round(size * 0.82)}
      style={{
        width: Math.round(size * 0.82),
        height: Math.round(size * 0.82),
        objectFit: "contain",
        display: "block",
        filter: "drop-shadow(0 1px 2px rgba(7, 9, 14, 0.16))",
      }}
    />
  </span>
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
 * Custom Botanical Flower SVG for each stage of the conversational WhatsApp journey (Zero Emojis)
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

export type BeeMood = "focused" | "happy" | "sleepy" | "royal" | "calm";

/**
 * Canonical 2D Pixel Art Queen Bee Sprite — 1:1 parity with `drawPixelBee` (`isQueen: true`)
 * in `PixelHiveCanvas.tsx` (12×10 pixel grid scaled to integer blocks with `crispEdges`).
 */
export const QueenBeeGlyph: React.FC<{
  size?: number;
  className?: string;
}> = ({ size = 54, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    shapeRendering="crispEdges"
    aria-hidden="true"
    className={className}
    style={{
      overflow: "visible",
      imageRendering: "pixelated",
      flexShrink: 0,
    }}
  >
    {/* Ground pixel shadow */}
    <rect x="8" y="27" width="16" height="3" fill="rgba(29, 28, 27, 0.22)" />

    {/* Pixelated wings */}
    <rect x="9" y="5" width="8" height="8" fill="#1d1c1b" />
    <rect x="10" y="6" width="6" height="6" fill="#ffffff" />
    <rect x="17" y="7" width="5" height="5" fill="#ffffff" />

    {/* Royal Pixel Crown (3 prongs + amber band + #78350f border) */}
    <rect x="16" y="5" width="9" height="6" fill="#78350f" />
    <rect x="17" y="6" width="7" height="4" fill="#fbbf24" />
    <rect x="17" y="3" width="2" height="3" fill="#fbbf24" />
    <rect x="20" y="2" width="2" height="4" fill="#fbbf24" />
    <rect x="23" y="3" width="2" height="3" fill="#fbbf24" />

    {/* Dark pixel body block */}
    <rect x="6" y="13" width="20" height="10" fill="#1d1c1b" />

    {/* 3 Royal honey stripes (#f59e0b) */}
    <rect x="8" y="14" width="4" height="8" fill="#f59e0b" />
    <rect x="14" y="14" width="4" height="8" fill="#f59e0b" />
    <rect x="20" y="14" width="5" height="8" fill="#f59e0b" />

    {/* Pixel eye (white sclera + dark pupil) */}
    <rect x="22" y="15" width="3" height="3" fill="#ffffff" />
    <rect x="23" y="16" width="2" height="2" fill="#1d1c1b" />

    {/* Pixel antenna */}
    <rect x="23" y="11" width="2" height="3" fill="#1d1c1b" />
    <rect x="25" y="9" width="2" height="2" fill="#1d1c1b" />
  </svg>
);

/**
 * Canonical 2D Pixel Art Worker / Scout Bee Sprite — 1:1 parity with `drawPixelBee`
 * in `PixelHiveCanvas.tsx` (12×10 pixel grid scaled to integer blocks with `crispEdges`).
 * Supports state-specific enclosures (`INCUBATING` wax cocoon, `QUARANTINED` terracotta dome),
 * `reading` cyan visor, and golden pollen basket.
 */
export const ScoutBeeGlyph: React.FC<{
  size?: number;
  mood?: BeeMood;
  state?: ScoutState;
  jitter?: HumanJitterPhase;
  carryingPollen?: boolean;
  className?: string;
}> = ({
  size = 24,
  mood = "focused",
  state,
  jitter,
  carryingPollen = false,
  className,
}) => {
  const isQuarantined = state === "QUARANTINED" || mood === "sleepy";
  const isIncubating = state === "INCUBATING";
  const bodyGold = isQuarantined
    ? "#e07a5f"
    : isIncubating
      ? "#fcd34d"
      : "#fbbf24";
  const wingFill = isQuarantined ? "#e1dad2" : "#ffffff";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
      style={{
        overflow: "visible",
        imageRendering: "pixelated",
        flexShrink: 0,
      }}
    >
      {/* Amber wax cocoon pixel enclosure when INCUBATING */}
      {isIncubating && (
        <>
          <rect
            x="3"
            y="4"
            width="26"
            height="24"
            fill="rgba(245, 158, 11, 0.22)"
          />
          <rect x="5" y="2" width="22" height="2" fill="#d97706" />
          <rect x="5" y="28" width="22" height="2" fill="#d97706" />
          <rect x="2" y="5" width="2" height="22" fill="#d97706" />
          <rect x="28" y="5" width="2" height="22" fill="#d97706" />
        </>
      )}

      {/* Terracotta dashed recovery enclosure when QUARANTINED */}
      {isQuarantined && (
        <>
          <rect
            x="3"
            y="4"
            width="26"
            height="24"
            fill="rgba(200, 75, 49, 0.14)"
          />
          <rect x="6" y="2" width="5" height="2" fill="#c84b31" />
          <rect x="14" y="2" width="5" height="2" fill="#c84b31" />
          <rect x="22" y="2" width="4" height="2" fill="#c84b31" />
          <rect x="6" y="28" width="5" height="2" fill="#c84b31" />
          <rect x="14" y="28" width="5" height="2" fill="#c84b31" />
          <rect x="22" y="28" width="4" height="2" fill="#c84b31" />
          <rect x="2" y="7" width="2" height="5" fill="#c84b31" />
          <rect x="2" y="16" width="2" height="5" fill="#c84b31" />
          <rect x="28" y="7" width="2" height="5" fill="#c84b31" />
          <rect x="28" y="16" width="2" height="5" fill="#c84b31" />
        </>
      )}

      {/* Ground pixel shadow */}
      <rect x="8" y="27" width="16" height="3" fill="rgba(29, 28, 27, 0.22)" />

      {/* Pixelated wings (left wing bordered in #1d1c1b + right wing) */}
      <rect x="9" y="5" width="8" height="8" fill="#1d1c1b" />
      <rect x="10" y="6" width="6" height="6" fill={wingFill} />
      <rect x="17" y="7" width="5" height="5" fill={wingFill} />

      {/* Dark pixel body block (#1d1c1b) */}
      <rect x="6" y="13" width="20" height="10" fill="#1d1c1b" />

      {/* 3 Honey stripes matching drawPixelBee */}
      <rect x="8" y="14" width="4" height="8" fill={bodyGold} />
      <rect x="14" y="14" width="4" height="8" fill={bodyGold} />
      <rect x="20" y="14" width="5" height="8" fill={bodyGold} />

      {/* Pixel eye (white sclera + dark pupil) */}
      <rect x="22" y="15" width="3" height="3" fill="#ffffff" />
      <rect x="23" y="16" width="2" height="2" fill="#1d1c1b" />

      {/* Cyan reading visor when Human Jitter is "reading" */}
      {jitter === "reading" && (
        <rect
          x="21"
          y="14"
          width="5"
          height="4"
          fill="rgba(14, 165, 233, 0.88)"
        />
      )}

      {/* Pixel antenna on front-top */}
      <rect x="23" y="11" width="2" height="3" fill="#1d1c1b" />
      <rect x="25" y="9" width="2" height="2" fill="#1d1c1b" />

      {/* Golden pixel pollen basket on legs when carryingPollen */}
      {carryingPollen && (
        <>
          <rect x="12" y="22" width="5" height="4" fill="#fbbf24" />
          <rect x="13" y="23" width="3" height="2" fill="#fef08a" />
        </>
      )}
    </svg>
  );
};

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

/**
 * Clean Queen Bee Live Stage (Version D1 — Sculpted Living Comb, Frameless/Headerless)
 */
export const ComputerUseBanner: React.FC<{
  activeScoutsCount: number;
  mappedCount: number;
  bees?: PixelBeeActor[];
  onPrimaryClick?: () => void;
  onSelectBee?: (beeName: string) => void;
  onSelectChamber?: (chamber: ColonyChamberId) => void;
}> = ({ bees, onSelectBee, onSelectChamber }) => {
  return (
    <div
      className="hf-banner-card"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        padding: 12,
        cursor: "default",
      }}
      aria-label="Queen's Chamber colony overview"
    >
      <QueenBannerPixelCanvas
        bees={bees}
        onSelectBee={onSelectBee}
        onSelectChamber={onSelectChamber}
      />
    </div>
  );
};
