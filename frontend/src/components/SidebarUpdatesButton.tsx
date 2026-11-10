import React, { useEffect, useState, useRef, useCallback } from "react";

interface SidebarUpdatesButtonProps {
  onOpenWhatsNew: () => void;
  className?: string;
}

type UpdateState =
  | "idle"
  | "searching"
  | "latest_version"
  | "downloading"
  | "ready_restart"
  | "restarting";

export const SidebarUpdatesButton: React.FC<SidebarUpdatesButtonProps> = ({
  onOpenWhatsNew,
  className = "",
}) => {
  const [updateState, setUpdateState] = useState<UpdateState>("idle");
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [hasUpdateAvailable, setHasUpdateAvailable] = useState<boolean>(false);
  const progressTimerRef = useRef<number | null>(null);
  const revertTimerRef = useRef<number | null>(null);

  // Check if an update was just installed and pending What's New
  useEffect(() => {
    try {
      const pendingWhatsNew = localStorage.getItem("agents_swarm_show_whats_new_on_restart");
      if (pendingWhatsNew) {
        localStorage.removeItem("agents_swarm_show_whats_new_on_restart");
        onOpenWhatsNew();
      }
    } catch {
      // ignore localStorage quota error
    }

    // Check system update status from backend API on initial mount
    fetch("/api/v1/system/version")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.update_available === "boolean") {
          setHasUpdateAvailable(data.update_available);
        }
      })
      .catch(() => {
        // Silently fallback
      });

    return () => {
      if (progressTimerRef.current) {
        window.clearInterval(progressTimerRef.current);
      }
      if (revertTimerRef.current) {
        window.clearTimeout(revertTimerRef.current);
      }
    };
  }, [onOpenWhatsNew]);

  const startDownloading = useCallback(() => {
    setUpdateState("downloading");
    setDownloadProgress(0);

    let currentPct = 0;
    if (progressTimerRef.current) {
      window.clearInterval(progressTimerRef.current);
    }

    progressTimerRef.current = window.setInterval(() => {
      // Progress simulation with natural speed variation
      const increment = Math.floor(Math.random() * 8) + 5; // 5% - 12%
      currentPct += increment;
      if (currentPct >= 100) {
        currentPct = 100;
        if (progressTimerRef.current) {
          window.clearInterval(progressTimerRef.current);
        }
        setDownloadProgress(100);
        // Transitions to YELLOW "Restart" state
        setUpdateState("ready_restart");
      } else {
        setDownloadProgress(currentPct);
      }
    }, 120);
  }, []);

  const handleCheckUpdates = async (e?: React.MouseEvent) => {
    // If already checking, downloading or restarting, do nothing
    if (
      updateState === "searching" ||
      updateState === "downloading" ||
      updateState === "restarting"
    ) {
      return;
    }

    // If already in ready_restart, proceed to restart
    if (updateState === "ready_restart") {
      setUpdateState("restarting");
      try {
        localStorage.setItem("agents_swarm_show_whats_new_on_restart", "true");
      } catch {
        // ignore
      }
      setTimeout(() => {
        window.location.reload();
      }, 500);
      return;
    }

    // Clear any pending revert timer from latest_version state
    if (revertTimerRef.current) {
      window.clearTimeout(revertTimerRef.current);
      revertTimerRef.current = null;
    }

    // 1. Transition immediately to Searching...
    setUpdateState("searching");

    // Developer convenience: holding Shift or Alt forces a simulated update available
    const forceSimulate = Boolean(e && (e.shiftKey || e.altKey));

    const startTime = Date.now();
    try {
      const res = await fetch("/api/v1/system/update/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ simulate: forceSimulate }),
      });
      const data = res.ok ? await res.json() : null;

      // Ensure searching state is visible for at least 900ms for natural UX
      const elapsed = Date.now() - startTime;
      if (elapsed < 900) {
        await new Promise((resolve) => setTimeout(resolve, 900 - elapsed));
      }

      if (data && data.update_available) {
        setHasUpdateAvailable(true);
        startDownloading();
      } else {
        // No update available: show "Latest Version"
        setHasUpdateAvailable(false);
        setUpdateState("latest_version");

        // Gracefully revert back to idle "Updates" after 3.8 seconds
        revertTimerRef.current = window.setTimeout(() => {
          setUpdateState("idle");
        }, 3800);
      }
    } catch {
      // Fallback on network error: show Latest Version then revert
      setUpdateState("latest_version");
      revertTimerRef.current = window.setTimeout(() => {
        setUpdateState("idle");
      }, 3000);
    }
  };

  // State 1: Searching...
  if (updateState === "searching") {
    return (
      <button
        type="button"
        className={`hf-sidebar-link ${className}`}
        style={{
          position: "relative",
          cursor: "wait",
          opacity: 0.9,
        }}
        title="Procurando atualizações no servidor..."
      >
        <span className="hf-sidebar-icon" aria-hidden="true">
          <svg
            className="animate-spin"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#3CE6AC"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        </span>

        <span
          className="hf-sidebar-label"
          style={{ color: "#3CE6AC", fontWeight: 600 }}
        >
          Searching...
        </span>
      </button>
    );
  }

  // State 2: Latest Version (Up to date)
  if (updateState === "latest_version") {
    return (
      <button
        type="button"
        onClick={handleCheckUpdates}
        className={`hf-sidebar-link ${className}`}
        title="Agents Swarm está na versão mais recente. Clique para buscar novamente."
        style={{
          position: "relative",
          backgroundColor: "rgba(16, 185, 129, 0.08)",
          borderColor: "rgba(16, 185, 129, 0.25)",
        }}
      >
        <span className="hf-sidebar-icon" aria-hidden="true">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#10B981"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>

        <span
          className="hf-sidebar-label"
          style={{ color: "#10B981", fontWeight: 600 }}
        >
          Latest Version
        </span>

        <span
          style={{
            marginLeft: "auto",
            width: 6,
            height: 6,
            borderRadius: "50%",
            backgroundColor: "#10B981",
            boxShadow: "0 0 6px rgba(16, 185, 129, 0.6)",
          }}
        />
      </button>
    );
  }

  // State 3: Downloading / Updating progress bar (0% - 100%)
  if (updateState === "downloading") {
    return (
      <button
        type="button"
        className={`hf-sidebar-link ${className}`}
        style={{
          position: "relative",
          overflow: "hidden",
          cursor: "wait",
        }}
        title={`Baixando pacote de atualização (${downloadProgress}%)...`}
      >
        {/* Dynamic progress fill bar inside the button */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            bottom: 0,
            width: `${downloadProgress}%`,
            backgroundColor: "rgba(60, 230, 172, 0.18)",
            transition: "width 0.12s ease-out",
            zIndex: 0,
          }}
        />

        <span
          className="hf-sidebar-icon"
          aria-hidden="true"
          style={{ position: "relative", zIndex: 1 }}
        >
          <svg
            className="animate-spin"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#3CE6AC"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        </span>

        <span
          className="hf-sidebar-label"
          style={{ position: "relative", zIndex: 1, fontWeight: 600 }}
        >
          Updating {downloadProgress}%
        </span>
      </button>
    );
  }

  // State 4: Yellow Restart button (100% completed)
  if (updateState === "ready_restart" || updateState === "restarting") {
    return (
      <button
        type="button"
        onClick={handleCheckUpdates}
        className={`hf-sidebar-link ${className}`}
        style={{
          position: "relative",
          backgroundColor: "#F59E0B",
          color: "#000000",
          border: "1px solid #D97706",
          fontWeight: 700,
          boxShadow: "0 2px 8px rgba(245, 158, 11, 0.35)",
          transition: "all 0.2s ease",
        }}
        title="Clique para reiniciar a aplicação e instalar o update"
      >
        <span className="hf-sidebar-icon" aria-hidden="true">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#000000"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M23 4v6h-6" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </span>

        <span className="hf-sidebar-label" style={{ color: "#000000" }}>
          {updateState === "restarting" ? "Restarting..." : "Restart"}
        </span>

        <span
          style={{
            marginLeft: "auto",
            fontSize: 9,
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            padding: "1px 5px",
            borderRadius: 4,
            backgroundColor: "rgba(0, 0, 0, 0.15)",
            color: "#000000",
          }}
        >
          100%
        </span>
      </button>
    );
  }

  // State 5: Idle state ("Updates")
  return (
    <button
      type="button"
      onClick={handleCheckUpdates}
      className={`hf-sidebar-link ${className}`}
      title="Verificar e buscar atualizações do Agents Swarm"
      style={{ position: "relative" }}
    >
      <span className="hf-sidebar-icon" aria-hidden="true">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      </span>

      <span className="hf-sidebar-label">Updates</span>

      {hasUpdateAvailable && (
        <span
          title="Nova atualização disponível"
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            backgroundColor: "#3CE6AC",
            marginLeft: "auto",
            boxShadow: "0 0 6px rgba(60, 230, 172, 0.6)",
          }}
        />
      )}
    </button>
  );
};
