import React from "react";

/**
 * Dispatches an event to open the system Pre-flight Diagnostic Modal.
 */
export function triggerPreflightModal(reason?: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("open-preflight-modal", {
        detail: { reason: reason || null },
      })
    );
  }
}

/**
 * Intercepts Langfuse link clicks if Docker is known to be offline.
 */
export function handleLangfuseLinkClick(
  e: React.MouseEvent<HTMLAnchorElement>,
  _targetUrl?: string | null
): boolean {
  if (typeof window === "undefined") return true;

  const dockerRunning = window.sessionStorage.getItem("hive_docker_running");
  if (dockerRunning === "false") {
    e.preventDefault();
    triggerPreflightModal(
      "Langfuse could not be opened because Docker Desktop is inactive. Start Docker Desktop to access the observability UI."
    );
    return false;
  }
  return true;
}
