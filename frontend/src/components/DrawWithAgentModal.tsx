import React, { useEffect, useRef, useState } from "react";

interface Point {
  x: number;
  y: number;
  pressure?: number;
  time?: number;
}

interface Stroke {
  points: Point[];
  color: string;
  width: number;
}

export interface DrawingAttachment {
  dataUrl: string;
  strokesCount: number;
  timestamp: string;
}

interface DrawWithAgentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendDrawing?: (attachment: DrawingAttachment) => void;
}

const COLORS = [
  { name: "Framey Mint", hex: "#3CE6AC" },
  { name: "Honey Gold", hex: "#F5B82E" },
  { name: "Terracotta", hex: "#E07A5F" },
  { name: "Pure White", hex: "#FFFFFF" },
  { name: "Cyan Air", hex: "#52B4FD" },
];

export const DrawWithAgentModal: React.FC<DrawWithAgentModalProps> = ({
  isOpen,
  onClose,
  onSendDrawing,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [selectedColor, setSelectedColor] = useState<string>("#3CE6AC");
  const [baseWidth, setBaseWidth] = useState<number>(4);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);

  // Mascote position (brush follows pointer, body swings clear)
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [mascotPos, setMascotPos] = useState<{ x: number; y: number }>({ x: 100, y: 100 });

  // Smooth animation loop for Framey body following the brush
  useEffect(() => {
    if (!isOpen) return;

    let animId: number;
    const animate = () => {
      if (pointerPos) {
        setMascotPos((prev) => {
          // Target mascot body offset: ~36px to the upper-left of pointer so it clears the stroke
          const targetX = pointerPos.x - 38;
          const targetY = pointerPos.y - 42;
          const dx = targetX - prev.x;
          const dy = targetY - prev.y;
          // Spring dampening
          return {
            x: prev.x + dx * 0.18,
            y: prev.y + dy * 0.18,
          };
        });
      }
      animId = requestAnimationFrame(animate);
    };

    animId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animId);
  }, [isOpen, pointerPos]);

  // Resize canvas to full window
  useEffect(() => {
    if (!isOpen) return;

    const handleResize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      redrawAll(strokes);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isOpen, strokes]);

  const redrawAll = (strokeList: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const stroke of strokeList) {
      if (stroke.points.length < 2) continue;

      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Draw tapered smooth stroke
      for (let i = 1; i < stroke.points.length; i++) {
        const p0 = stroke.points[i - 1];
        const p1 = stroke.points[i];

        // Tapering: thinner at high speed or near start/end
        const progress = i / stroke.points.length;
        const taperFactor = Math.sin(progress * Math.PI) * 0.8 + 0.2;
        const currentW = Math.max(1.5, stroke.width * taperFactor);

        ctx.lineWidth = currentW;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDrawing(true);

    const pt: Point = { x: e.clientX, y: e.clientY, time: Date.now() };
    const newStroke: Stroke = {
      points: [pt],
      color: selectedColor,
      width: baseWidth,
    };
    currentStrokeRef.current = newStroke;
    setPointerPos({ x: e.clientX, y: e.clientY });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setPointerPos({ x: e.clientX, y: e.clientY });

    if (!isDrawing || !currentStrokeRef.current) return;

    const pt: Point = { x: e.clientX, y: e.clientY, time: Date.now() };
    currentStrokeRef.current.points.push(pt);

    // Progressive live drawing
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pts = currentStrokeRef.current.points;
    if (pts.length >= 2) {
      const p0 = pts[pts.length - 2];
      const p1 = pts[pts.length - 1];
      ctx.save();
      ctx.strokeStyle = selectedColor;
      ctx.lineWidth = baseWidth;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.restore();
    }
  };

  const handlePointerUp = () => {
    if (isDrawing && currentStrokeRef.current) {
      const finishedStroke = currentStrokeRef.current;
      setStrokes((prev) => [...prev, finishedStroke]);
      currentStrokeRef.current = null;
      setIsDrawing(false);
      redrawAll([...strokes, finishedStroke]);
    }
  };

  const handleClear = () => {
    setStrokes([]);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const handleUndo = () => {
    const updated = strokes.slice(0, -1);
    setStrokes(updated);
    redrawAll(updated);
  };

  const handleSend = () => {
    const canvas = canvasRef.current;
    if (!canvas || strokes.length === 0) {
      onClose();
      return;
    }

    // Export drawing with transparent background
    const dataUrl = canvas.toDataURL("image/png");
    if (onSendDrawing) {
      onSendDrawing({
        dataUrl,
        strokesCount: strokes.length,
        timestamp: new Date().toISOString(),
      });
    }
    handleClear();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[120] select-none touch-none overflow-hidden bg-black/40 backdrop-blur-[2px]">
      {/* Top Banner Toolbar */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#171615]/90 border border-white/15 text-white shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-2 pr-3 border-r border-white/10">
          <span className="text-sm font-semibold tracking-tight text-white flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#3CE6AC] animate-ping" />
            Draw with Framey
          </span>
          <span className="text-[11px] text-white/50 hidden sm:inline">
            Desenhe na tela para guiar o agente
          </span>
        </div>

        {/* Color Palette */}
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              onClick={() => setSelectedColor(c.hex)}
              className="w-6 h-6 rounded-full transition-transform flex items-center justify-center"
              style={{
                backgroundColor: c.hex,
                transform: selectedColor === c.hex ? "scale(1.2)" : "scale(1)",
                boxShadow:
                  selectedColor === c.hex
                    ? `0 0 0 2px #171615, 0 0 0 4px ${c.hex}`
                    : "none",
              }}
              title={c.name}
            />
          ))}
        </div>

        {/* Thickness */}
        <div className="flex items-center gap-1 pl-2 border-l border-white/10">
          {[2, 4, 8].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setBaseWidth(w)}
              className={`w-6 h-6 rounded-md text-xs flex items-center justify-center font-mono ${
                baseWidth === w
                  ? "bg-white/20 text-white font-bold"
                  : "text-white/40 hover:text-white"
              }`}
            >
              {w}
            </button>
          ))}
        </div>

        {/* Actions: Undo, Clear, Close, Send */}
        <div className="flex items-center gap-1.5 pl-2 border-l border-white/10">
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            className="px-2.5 py-1 text-xs rounded-lg bg-white/5 hover:bg-white/15 text-white/80 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            Desfazer
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={strokes.length === 0}
            className="px-2.5 py-1 text-xs rounded-lg bg-white/5 hover:bg-white/15 text-white/80 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            Limpar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 text-xs rounded-lg bg-white/5 hover:bg-white/15 text-white/60 hover:text-white transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={strokes.length === 0}
            className="px-3.5 py-1 text-xs font-semibold rounded-lg bg-[#3CE6AC] text-[#0C1E17] hover:bg-[#3CE6AC]/90 transition-all shadow-md disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1"
          >
            <span>💬</span> Anexar ao Chat ({strokes.length})
          </button>
        </div>
      </div>

      {/* Interactive Drawing Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="w-full h-full cursor-crosshair"
      />

      {/* Floating Animated Framey Mascot with Artist Beret & Brush */}
      {pointerPos && (
        <div
          className="pointer-events-none absolute transition-transform duration-75 ease-out z-40"
          style={{
            left: mascotPos.x,
            top: mascotPos.y,
            transform: "translate(-50%, -50%)",
          }}
        >
          {/* Framey SVG Mascot */}
          <svg width="48" height="48" viewBox="0 0 64 64" fill="none">
            {/* Soft Shadow */}
            <ellipse cx="32" cy="56" rx="16" ry="4" fill="rgba(0,0,0,0.3)" />

            {/* Framey Triangle Body (Mint Green) */}
            <path
              d="M18 48 C14 48 12 44 14 40 L28 16 C30 12 34 12 36 16 L50 40 C52 44 50 48 46 48 Z"
              fill="#3CE6AC"
              stroke="#2abf8b"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />

            {/* White Eye with Pupil looking at the cursor */}
            <circle cx="34" cy="30" r="5" fill="#FFFFFF" />
            <circle cx="35.5" cy="31" r="2.2" fill="#171615" />

            {/* Artist Red Beret Hat (#D9374B) */}
            <g data-beret="true">
              <path
                d="M19 22 C17 14 30 11 38 13 C45 15 48 20 44 24 C38 23 27 23 19 22 Z"
                fill="#D9374B"
              />
              <path
                d="M32 12 C32 9 34 8 35 9 C35 11 34 12 32 12 Z"
                fill="#9F1F33"
              />
              <path
                d="M21 21 C27 20 37 21 42 23"
                stroke="#FFFFFF"
                strokeOpacity="0.35"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </g>

            {/* Artist Paintbrush pointing toward the exact pointer */}
            <g transform="translate(36, 42) rotate(35)">
              <rect x="-2" y="0" width="4" height="20" rx="1" fill="#B5763F" />
              <rect x="-2.5" y="16" width="5" height="4" rx="0.5" fill="#D9DDE3" />
              <path
                d="M-2.5 20 C-2.5 24 0 27 0 27 C0 27 2.5 24 2.5 20 Z"
                fill={selectedColor}
              />
            </g>
          </svg>
        </div>
      )}
    </div>
  );
};
