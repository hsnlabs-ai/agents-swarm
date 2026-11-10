import React, { useEffect, useState } from "react";

interface UpdateNotifierProps {
  currentVersion?: string;
  onOpenWhatsNew: () => void;
  onOpenDrawTool?: () => void;
}

export const UpdateNotifier: React.FC<UpdateNotifierProps> = ({
  currentVersion = "v2.12.0",
  onOpenWhatsNew,
  onOpenDrawTool,
}) => {
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [updatePercent, setUpdatePercent] = useState<number>(0);
  const [dismissed, setDismissed] = useState<boolean>(false);

  useEffect(() => {
    // Check system version and update status
    fetch("/api/v1/system/version")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.update_available) {
          setUpdateAvailable(true);
        }
      })
      .catch(() => {
        // offline or fallback
      });

    // Check if user has already seen this build's What's New
    try {
      const seen = localStorage.getItem("agents_swarm_whats_new_seen");
      if (!seen) {
        // Show update bubble once to welcome user to the new build
        setUpdateAvailable(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleStartUpdate = () => {
    setIsUpdating(true);
    setUpdatePercent(12);

    // Simulate animated update download & installation (12% -> 48% -> 85% -> 100%)
    const steps = [
      { pct: 28, delay: 400 },
      { pct: 48, delay: 900 },
      { pct: 76, delay: 1500 },
      { pct: 100, delay: 2100 },
    ];

    steps.forEach(({ pct, delay }) => {
      setTimeout(() => {
        setUpdatePercent(pct);
        if (pct === 100) {
          setTimeout(() => {
            setIsUpdating(false);
            setUpdateAvailable(false);
            setDismissed(true);
            onOpenWhatsNew();
          }, 400);
        }
      }, delay);
    });
  };

  return (
    <div className="fixed bottom-3 right-4 z-50 flex items-center gap-2 select-none">
      {/* Draw with Framey quick shortcut pill */}
      {onOpenDrawTool && (
        <button
          type="button"
          onClick={onOpenDrawTool}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#171615]/80 text-white/80 border border-white/10 hover:border-[#3CE6AC]/50 hover:text-white backdrop-blur-md transition-all shadow-md group"
          title="Desenhe na tela para guiar o agente"
        >
          <span className="text-xs group-hover:scale-125 transition-transform">🎨</span>
          <span>Draw with Framey</span>
        </button>
      )}

      {/* What's New trigger pill */}
      <button
        type="button"
        onClick={onOpenWhatsNew}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono font-medium bg-[#171615]/80 text-[#3CE6AC] border border-[#3CE6AC]/30 hover:bg-[#3CE6AC]/10 backdrop-blur-md transition-all shadow-md"
        title="Ver novidades desta versão"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[#3CE6AC] animate-pulse" />
        <span>What's new</span>
        <span className="text-[10px] opacity-75">{currentVersion}</span>
      </button>

      {/* Floating Mascot & Update Bubble (Prints 1 & 2) */}
      {updateAvailable && !dismissed && (
        <div className="absolute bottom-full right-0 mb-3 flex flex-col items-end pointer-events-auto animate-bounce-subtle">
          {/* Tooltip speech bubble */}
          <div className="relative mb-2 px-3.5 py-1.5 rounded-xl bg-[#262422] border border-white/15 text-white shadow-xl text-xs flex items-center gap-2 max-w-[240px]">
            <span>There's a new update. Click here.</span>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="text-white/40 hover:text-white text-xs leading-none ml-1"
            >
              ×
            </button>
            {/* Bubble arrow pointing down */}
            <div className="absolute top-full right-8 -mt-1 w-2 h-2 rotate-45 bg-[#262422] border-r border-b border-white/15" />
          </div>

          {/* Animated Framey Mascot leaning toward button */}
          <div className="mr-6 mb-1">
            <svg width="34" height="34" viewBox="0 0 64 64" fill="none">
              <path
                d="M18 48 C14 48 12 44 14 40 L28 16 C30 12 34 12 36 16 L50 40 C52 44 50 48 46 48 Z"
                fill="#3CE6AC"
                stroke="#2abf8b"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <circle cx="34" cy="30" r="5" fill="#FFFFFF" />
              <circle cx="35.5" cy="31" r="2.2" fill="#171615" />
            </svg>
          </div>

          {/* Update Action Button or Circular Progress Ring */}
          {!isUpdating ? (
            <button
              type="button"
              onClick={handleStartUpdate}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#3CE6AC] text-[#0c1e17] hover:bg-[#3CE6AC]/90 transition-all shadow-lg active:scale-95"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
              <span>Update the app</span>
            </button>
          ) : (
            <div className="relative w-12 h-12 flex items-center justify-center">
              {/* Circular SVG Ring (Print 2: 48%) */}
              <svg className="w-12 h-12 -rotate-90" viewBox="0 0 36 36">
                <path
                  className="text-white/10"
                  strokeWidth="3.2"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  className="text-[#3CE6AC] transition-all duration-300"
                  strokeDasharray={`${updatePercent}, 100`}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <span className="absolute text-[11px] font-bold font-mono text-white">
                {updatePercent}%
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
