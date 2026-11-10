import React, { useEffect, useState, useRef } from "react";

interface SidebarUpdatesButtonProps {
  onOpenWhatsNew: () => void;
  className?: string;
}

type UpdateState = "idle" | "downloading" | "ready_restart" | "restarting";

export const SidebarUpdatesButton: React.FC<SidebarUpdatesButtonProps> = ({
  onOpenWhatsNew,
  className = "",
}) => {
  const [updateState, setUpdateState] = useState<UpdateState>("idle");
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [hasUpdateAvailable, setHasUpdateAvailable] = useState<boolean>(true);
  const progressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    // Check if an update was just installed and pending What's New
    try {
      const pendingWhatsNew = localStorage.getItem("agents_swarm_show_whats_new_on_restart");
      if (pendingWhatsNew) {
        localStorage.removeItem("agents_swarm_show_whats_new_on_restart");
        onOpenWhatsNew();
      }
    } catch {
      // ignore localStorage quota error
    }

    // Check system update status from backend API
    fetch("/api/v1/system/version")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.update_available === "boolean") {
          setHasUpdateAvailable(data.update_available);
        }
      })
      .catch(() => {
        // Fallback: keep enabled so user can always trigger check/update
      });

    return () => {
      if (progressTimerRef.current) {
        window.clearInterval(progressTimerRef.current);
      }
    };
  }, [onOpenWhatsNew]);

  const handleButtonClick = () => {
    if (updateState === "idle") {
      // Start download from 0% to 100%
      setUpdateState("downloading");
      setDownloadProgress(0);

      let currentPct = 0;
      progressTimerRef.current = window.setInterval(() => {
        // Simulate package download with realistic speed variability
        const increment = Math.floor(Math.random() * 8) + 4; // 4% - 11%
        currentPct += increment;
        if (currentPct >= 100) {
          currentPct = 100;
          if (progressTimerRef.current) {
            window.clearInterval(progressTimerRef.current);
          }
          setDownloadProgress(100);
          // Transitions immediately to YELLOW "Restart" state
          setUpdateState("ready_restart");
        } else {
          setDownloadProgress(currentPct);
        }
      }, 140);
    } else if (updateState === "ready_restart") {
      // Clicked "Restart" button
      setUpdateState("restarting");
      try {
        localStorage.setItem("agents_swarm_show_whats_new_on_restart", "true");
      } catch {
        // ignore
      }

      // Briefly show restart transition then reload and present What's New
      setTimeout(() => {
        // In native web or webview, trigger reload
        window.location.reload();
      }, 600);
    }
  };

  // 1. Downloading state: shows progress percentage with dynamic bar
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
        title={`Downloading update package (${downloadProgress}%)...`}
      >
        {/* Progress fill bar inside the button */}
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
          Downloading {downloadProgress}%
        </span>
      </button>
    );
  }

  // 2. Yellow Restart state: when 100% downloaded
  if (updateState === "ready_restart" || updateState === "restarting") {
    return (
      <button
        type="button"
        onClick={handleButtonClick}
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

  // 3. Normal / Idle state: looks just like the rest of the menu items
  return (
    <button
      type="button"
      onClick={handleButtonClick}
      className={`hf-sidebar-link ${className}`}
      title="Verificar e baixar atualizações do Agents Swarm"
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
