import React, { useEffect, useState } from "react";

export interface ReleaseNoteScene {
  headline: string;
  line: string;
  capture?: string | null;
  seconds: number;
}

export interface WhatsNewData {
  schema: number;
  build: string;
  version: string;
  date: string;
  title: string;
  summary: string;
  new: string[];
  improved: string[];
  fixed: string[];
  commits?: string[];
  scenes: ReleaseNoteScene[];
}

interface WhatsNewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDrawTool?: () => void;
}

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
  isOpen,
  onClose,
  onOpenDrawTool,
}) => {
  const [data, setData] = useState<WhatsNewData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [progress, setProgress] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setIsLoading(true);

    fetch("/api/v1/system/whats-new")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch What's New");
        return res.json();
      })
      .then((json: WhatsNewData) => {
        if (isMounted) {
          setData(json);
          setIsLoading(false);
          // Save in localStorage so user isn't prompted repeatedly for the same build
          try {
            localStorage.setItem("agents_swarm_whats_new_seen", json.build);
          } catch {
            // ignore localStorage quota errors
          }
        }
      })
      .catch(() => {
        if (isMounted) {
          setData({
            schema: 1,
            build: "v2.12.0",
            version: "2.12.0",
            date: "2026-11-10",
            title: "Draw with Framey & In-App Updates",
            summary:
              "O assistente Framey agora desenha com você: traços suaves com afunilamento de tinta e envio direto para o chat do agente de IA.",
            new: [
              "Draw with Framey: selecione Draw para o assistente equipar a boina de artista e acompanhar seu cursor na tela.",
              "What's New nativo: acompanhe melhorias visuais e notas de release a cada nova versão SemVer.",
              "In-App Update Notifier: aviso reativo de novas versões com mascote e progresso circular.",
            ],
            improved: [
              "Traços com suavização automática e atenuação caligráfica (ink tapering) por velocidade.",
              "Ao enviar, os traços são agrupados e anexados diretamente à conversa com os agentes.",
              "Feed e telemetria da colmeia respondem com latência zero.",
            ],
            fixed: [
              "Sincronização determinística e paridade entre instâncias de desenvolvimento, estável e playground.",
            ],
            scenes: [
              {
                headline: "Draw with Framey & Agent",
                line: "Escolha Draw: o assistente põe a boina e a ponta do pincel acompanha o seu cursor.",
                capture: null,
                seconds: 6,
              },
              {
                headline: "Anotações levadas ao Chat",
                line: "Ao enviar, suas marcações visuais são levadas direto para o prompt da IA.",
                capture: null,
                seconds: 5,
              },
              {
                headline: "Atualizações Contínuas",
                line: "Saiba das novidades sem interromper seu fluxo de trabalho na colmeia.",
                capture: null,
                seconds: 4,
              },
            ],
          });
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Scene auto-advance timer
  useEffect(() => {
    if (!isOpen || !isPlaying || !data || data.scenes.length === 0) return;

    const currentScene = data.scenes[activeSceneIndex] || data.scenes[0];
    const durationMs = (currentScene.seconds || 5) * 1000;
    const intervalMs = 100;
    const step = 100 / (durationMs / intervalMs);

    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev + step >= 100) {
          setActiveSceneIndex((idx) => (idx + 1) % data.scenes.length);
          return 0;
        }
        return prev + step;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isOpen, isPlaying, data, activeSceneIndex]);

  // Keydown ESC to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentScene = data?.scenes?.[activeSceneIndex] || {
    headline: data?.title || "What's new",
    line: data?.summary || "",
    seconds: 5,
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm transition-opacity"
      role="dialog"
      aria-modal="true"
      aria-label="What's new release notes"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-[620px] max-h-[90vh] overflow-y-auto rounded-2xl bg-[#171615] border border-white/10 text-white shadow-2xl flex flex-col"
        style={{
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.64), 0 0 0 1px rgba(255, 255, 255, 0.08)",
        }}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-white/5">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isLoading ? "bg-[#F5B82E] animate-ping" : "bg-[#3CE6AC] animate-pulse"
              }`}
            />
            <h2 className="text-[17px] font-semibold tracking-tight text-white/95">
              What’s new
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6">
          {/* Visual Scene Screen / Video Player Mockup */}
          <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#0c0b0a] border border-white/10 flex flex-col justify-between p-5 select-none group">
            {/* Screen Top Status */}
            <div className="flex items-center justify-between z-10">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium tracking-wide uppercase bg-black/60 border border-white/15 text-[#3CE6AC]">
                HYPERFRAMES • {data?.build || "LATEST"}
              </span>
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className="px-2 py-1 rounded text-xs bg-black/50 text-white/70 hover:text-white border border-white/10"
              >
                {isPlaying ? "Pause" : "Play"}
              </button>
            </div>

            {/* Scene Visual Representation */}
            <div className="my-auto flex flex-col items-center justify-center text-center px-4">
              {activeSceneIndex === 0 && (
                <div className="relative mb-3 flex items-center justify-center">
                  <div className="w-16 h-16 rounded-full bg-[#3CE6AC]/15 border border-[#3CE6AC]/40 flex items-center justify-center animate-pulse">
                    <span className="text-2xl">🎨</span>
                  </div>
                  {/* Artist beret indicator */}
                  <div className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#D9374B] text-white">
                    BERET
                  </div>
                </div>
              )}
              {activeSceneIndex === 1 && (
                <div className="mb-3 w-16 h-16 rounded-2xl bg-[#52B4FD]/15 border border-[#52B4FD]/40 flex items-center justify-center">
                  <span className="text-2xl">💬</span>
                </div>
              )}
              {activeSceneIndex === 2 && (
                <div className="mb-3 w-16 h-16 rounded-full bg-[#F5B82E]/15 border border-[#F5B82E]/40 flex items-center justify-center">
                  <span className="text-2xl">⚡</span>
                </div>
              )}

              <h3 className="text-xl font-bold text-white tracking-tight">
                {currentScene.headline}
              </h3>
              <p className="mt-1.5 text-sm text-white/70 max-w-[420px] leading-relaxed">
                {currentScene.line}
              </p>
            </div>

            {/* Bottom Progress Bar & Scene Selectors */}
            <div className="z-10 space-y-2">
              <div className="flex gap-1.5">
                {(data?.scenes || []).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveSceneIndex(idx);
                      setProgress(0);
                    }}
                    className="flex-1 h-1.5 rounded-full overflow-hidden bg-white/20 hover:bg-white/30 transition-colors"
                  >
                    <div
                      className="h-full bg-[#3CE6AC] transition-all"
                      style={{
                        width:
                          idx === activeSceneIndex
                            ? `${progress}%`
                            : idx < activeSceneIndex
                              ? "100%"
                              : "0%",
                      }}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Title and Release Header */}
          <div>
            <div className="flex items-center gap-3">
              <h3 className="text-xl font-bold text-white tracking-tight">
                {data?.title || "Draw with Framey"}
              </h3>
              <span className="px-2 py-0.5 rounded-md text-xs font-mono font-medium bg-[#3CE6AC]/20 text-[#3CE6AC] border border-[#3CE6AC]/30">
                {data?.build || "v2.12"}
              </span>
              <span className="text-xs text-white/40">
                {data?.date || "November 2026"}
              </span>
            </div>
            <p className="mt-2 text-sm text-white/75 leading-relaxed">
              {data?.summary}
            </p>
          </div>

          {/* New Section */}
          {data?.new && data.new.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#3CE6AC]">
                New
              </h4>
              <ul className="space-y-1.5 text-sm text-white/85">
                {data.new.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="text-[#3CE6AC] font-bold text-base leading-none mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Improved Section */}
          {data?.improved && data.improved.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#52B4FD]">
                Improved
              </h4>
              <ul className="space-y-1.5 text-sm text-white/85">
                {data.improved.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="text-[#52B4FD] font-bold text-base leading-none mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Fixed Section */}
          {data?.fixed && data.fixed.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#F5B82E]">
                Fixed
              </h4>
              <ul className="space-y-1.5 text-sm text-white/85">
                {data.fixed.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="text-[#F5B82E] font-bold text-base leading-none mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* GitHub Commits Section */}
          {data?.commits && data.commits.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white/50 flex items-center gap-2">
                <span>GitHub Commits & Releases</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/70 font-mono">
                  {data.commits.length} commits
                </span>
              </h4>
              <div className="bg-[#121110] rounded-lg p-3 border border-white/5 space-y-1.5 font-mono text-xs">
                {data.commits.map((commit, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-white/75 truncate">
                    <span className="text-[#3CE6AC] font-semibold flex-shrink-0">git</span>
                    <span className="truncate">{commit}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Action Footer */}
        <div className="px-6 py-4 border-t border-white/5 flex items-center justify-between bg-white/[0.02]">
          {onOpenDrawTool ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDrawTool();
              }}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#3CE6AC]/20 text-[#3CE6AC] border border-[#3CE6AC]/40 hover:bg-[#3CE6AC]/30 transition-all"
            >
              <span>🎨</span> Experimentar Draw with Framey
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
