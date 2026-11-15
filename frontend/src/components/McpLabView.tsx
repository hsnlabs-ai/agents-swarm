import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { McpLabTabId } from "../utils/routing";

interface McpResourceItem {
  uri: string;
  name: string;
  title: string;
  description: string;
  mime_type: string;
  backend_route: string;
  learning_note_pt: string;
}

interface McpToolProperty {
  type?: string;
  minimum?: number;
  maximum?: number;
  default?: unknown;
}

interface McpToolItem {
  name: string;
  title: string;
  description: string;
  category: "read_only" | "light_control" | string;
  read_only_hint: boolean;
  destructive_hint: boolean;
  idempotent_hint: boolean;
  backend_method: string;
  backend_route: string;
  input_schema: {
    type?: string;
    required?: string[];
    properties?: Record<string, McpToolProperty>;
  };
  example_args: Record<string, unknown>;
  learning_note_pt: string;
}

interface McpPromptItem {
  name: string;
  title: string;
  description: string;
  arguments: Array<{ name: string; required?: boolean; default?: string }>;
  learning_note_pt: string;
}

interface McpBlockedRouteItem {
  method: string;
  route: string;
  risk_level: string;
  reason_pt: string;
}

interface McpTraceItem {
  id: string;
  timestamp: string;
  source: "external_mcp_client" | "mcp_lab_simulator" | string;
  client: string;
  kind: string;
  name: string;
  method: string;
  path: string;
  status_code: number;
  latency_ms: number;
  response_bytes?: number | null;
  arguments?: Record<string, unknown>;
}

interface McpCatalogPayload {
  server: {
    name: string;
    cli_command: string;
    transport: string;
    protocol: string;
    version: string;
    base_url: string;
  };
  resources: McpResourceItem[];
  tools: McpToolItem[];
  prompts: McpPromptItem[];
  blocked_routes: McpBlockedRouteItem[];
  client_configs: {
    repo_dir: string;
    base_url: string;
    uv_config: Record<string, unknown>;
    direct_venv_config: Record<string, unknown>;
  };
  traces: McpTraceItem[];
}

interface McpSimulateResult {
  ok: boolean;
  tool?: McpToolItem;
  resource?: McpResourceItem;
  jsonrpc_request: Record<string, unknown>;
  jsonrpc_response: Record<string, unknown>;
  compacted_bytes: number;
  estimated_tokens: number;
  latency_ms: number;
  trace: McpTraceItem;
}

export interface KnownGardenOption {
  garden_id: string;
  garden_target_id: string;
  name: string;
}

interface McpLabViewProps {
  activeTab: McpLabTabId;
  onTabChange: (tab: McpLabTabId) => void;
  appVersion: string;
  knownGardens?: KnownGardenOption[];
}

const MAIN_TABS: Array<{ id: McpLabTabId; label: string }> = [
  { id: "workbench", label: "Workbench" },
  { id: "setup", label: "Conexão & Segurança" },
];

type IdePresetId = "antigravity" | "claude" | "cursor";

const IDE_HINTS: Record<IdePresetId, { label: string; hint: string }> = {
  antigravity: {
    label: "Antigravity",
    hint: "Adicione em MCP Servers no Antigravity (ou ~/.gemini/antigravity/mcp_config.json).",
  },
  claude: {
    label: "Claude Desktop",
    hint: "Cole em ~/Library/Application Support/Claude/claude_desktop_config.json.",
  },
  cursor: {
    label: "Cursor",
    hint: "Cole em .cursor/mcp.json no workspace ou em Cursor Settings → MCP.",
  },
};

function CopyTextButton({
  text,
  label,
  ariaLabel,
  dark = false,
}: {
  text: string;
  label: string;
  ariaLabel: string;
  dark?: boolean;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState<string>("");
  const timerRef = useRef<number | null>(null);
  const lastMsgRef = useRef<string>("");

  const handleCopy = async () => {
    if (!text.trim()) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = false;
    }
    const baseMsg = ok ? "Copiado" : "Erro";
    const nextMsg = baseMsg === lastMsgRef.current ? `${baseMsg}\u00A0` : baseMsg;
    lastMsgRef.current = baseMsg;
    setStatus(ok ? "copied" : "failed");
    setAnnouncement(nextMsg);
    timerRef.current = window.setTimeout(() => {
      setStatus("idle");
      setAnnouncement("");
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return (
    <span className="hf-mcp-copy-wrap">
      <button
        type="button"
        className={`hf-mcp-copy-btn ${dark ? "is-dark" : ""}`}
        aria-label={ariaLabel}
        data-copied={status === "copied" ? "" : undefined}
        data-failed={status === "failed" ? "" : undefined}
        onClick={() => void handleCopy()}
      >
        <span aria-hidden="true">
          {status === "copied" ? "✓" : status === "failed" ? "!" : "⧉"}
        </span>
        <span>
          {status === "copied" ? "Copiado" : status === "failed" ? "Erro" : label}
        </span>
      </button>
      <span
        className={`hf-mcp-copy-status ${dark ? "is-dark" : ""}`}
        role="status"
      >
        {announcement}
      </span>
    </span>
  );
}

export const McpLabView: React.FC<McpLabViewProps> = ({
  activeTab,
  onTabChange,
  knownGardens = [],
}) => {
  const baseId = useId();
  const mainTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const consoleTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [catalog, setCatalog] = useState<McpCatalogPayload | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Workbench state
  const [showFlowInfo, setShowFlowInfo] = useState<boolean>(false);
  const [packetPulse, setPacketPulse] = useState<boolean>(false);
  const pulseTimerRef = useRef<number | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedKind, setSelectedKind] = useState<"tool" | "resource" | "prompt">("tool");
  const [selectedKey, setSelectedKey] = useState<string>("get_hive_overview");
  const [resourceTargetId, setResourceTargetId] = useState<string>(
    knownGardens[0]?.garden_target_id || "sandbox"
  );

  // Runner state
  const [rawJsonMode, setRawJsonMode] = useState<boolean>(false);
  const [formArgs, setFormArgs] = useState<Record<string, unknown>>({
    max_turns: 6,
    max_logs: 8,
  });
  const [rawArgsText, setRawArgsText] = useState<string>(
    JSON.stringify({ max_turns: 6, max_logs: 8 }, null, 2)
  );
  const [simRunning, setSimRunning] = useState<boolean>(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<McpSimulateResult | null>(null);

  // Console state
  const [consoleTab, setConsoleTab] = useState<"response" | "traces">("response");
  const [traces, setTraces] = useState<McpTraceItem[]>([]);

  // Setup state
  const [idePreset, setIdePreset] = useState<IdePresetId>("antigravity");
  const [configMode, setConfigMode] = useState<"uv" | "venv">("uv");
  const [targetEnvPort, setTargetEnvPort] = useState<"8090" | "8091">("8090");

  const triggerPacketPulse = useCallback(() => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    setPacketPulse(false);
    window.requestAnimationFrame(() => {
      setPacketPulse(true);
      pulseTimerRef.current = window.setTimeout(() => {
        setPacketPulse(false);
      }, 1500);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch(`/api/mcp/catalog?_t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as McpCatalogPayload;
      setCatalog(data);
      setTraces(data.traces || []);
      setCatalogError(null);
      if (data.server?.base_url?.includes(":8091")) {
        setTargetEnvPort("8091");
      }
    } catch (err) {
      setCatalogError(
        err instanceof Error ? err.message : "Falha ao carregar catálogo MCP."
      );
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const fetchTraces = useCallback(async () => {
    try {
      const res = await fetch(`/api/mcp/traces?_t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { traces?: McpTraceItem[] };
      if (Array.isArray(data.traces)) {
        setTraces((prev) => {
          const next = data.traces || [];
          if (
            next.length > prev.length &&
            next[0]?.source === "external_mcp_client"
          ) {
            triggerPacketPulse();
          }
          return next;
        });
      }
    } catch {
      // Ignore transient errors during background polling
    }
  }, [triggerPacketPulse]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    if (activeTab !== "workbench") return;
    const timer = window.setInterval(() => {
      void fetchTraces();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeTab, fetchTraces]);

  const selectTool = (tool: McpToolItem) => {
    setSelectedKind("tool");
    setSelectedKey(tool.name);
    setSimError(null);
    const defaults = { ...(tool.example_args || {}) };
    setFormArgs(defaults);
    setRawArgsText(JSON.stringify(defaults, null, 2));
  };

  const selectResource = (res: McpResourceItem) => {
    setSelectedKind("resource");
    setSelectedKey(res.uri);
    setSimError(null);
  };

  const selectPrompt = (prompt: McpPromptItem) => {
    setSelectedKind("prompt");
    setSelectedKey(prompt.name);
    setSimError(null);
  };

  const simulateMcp = async (payload: {
    tool_name?: string;
    resource_uri?: string;
    arguments?: Record<string, unknown>;
  }) => {
    setSimError(null);
    setSimRunning(true);
    triggerPacketPulse();
    try {
      const res = await fetch("/api/mcp/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as McpSimulateResult & { detail?: string };
      if (!res.ok) {
        throw new Error(data.detail || `Erro HTTP ${res.status}`);
      }
      setSimResult(data);
      setConsoleTab("response");
      setTraces((prev) => [data.trace, ...prev].slice(0, 60));
    } catch (err) {
      setSimError(
        err instanceof Error ? err.message : "Falha ao executar chamada MCP."
      );
    } finally {
      setSimRunning(false);
    }
  };

  const runTool = (toolName: string, argsObj: Record<string, unknown>) =>
    simulateMcp({ tool_name: toolName, arguments: argsObj });

  const runResource = (uri: string) => simulateMcp({ resource_uri: uri });

  const handleSubmitRunner = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTool) return;
    let payloadArgs = formArgs;
    if (rawJsonMode) {
      try {
        const parsed = JSON.parse(rawArgsText.trim() || "{}");
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          throw new Error("Os argumentos JSON devem ser um objeto { ... }.");
        }
        payloadArgs = parsed as Record<string, unknown>;
      } catch (err) {
        setSimError(
          err instanceof Error ? err.message : "JSON inválido nos argumentos."
        );
        return;
      }
    }
    void runTool(activeTool.name, payloadArgs);
  };

  const handleMainTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % MAIN_TABS.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + MAIN_TABS.length) % MAIN_TABS.length;
    if (nextIdx !== null) {
      e.preventDefault();
      onTabChange(MAIN_TABS[nextIdx].id);
      mainTabRefs.current[nextIdx]?.focus();
    }
  };

  const handleConsoleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    const ids: Array<"response" | "traces"> = ["response", "traces"];
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const nextIdx = (idx + 1) % ids.length;
      setConsoleTab(ids[nextIdx]);
      consoleTabRefs.current[nextIdx]?.focus();
    }
  };

  const queryNorm = searchQuery.trim().toLowerCase();
  const filteredTools = useMemo(
    () =>
      (catalog?.tools || []).filter(
        (t) =>
          !queryNorm ||
          t.name.toLowerCase().includes(queryNorm) ||
          t.title.toLowerCase().includes(queryNorm)
      ),
    [catalog?.tools, queryNorm]
  );
  const filteredResources = useMemo(
    () =>
      (catalog?.resources || []).filter(
        (r) =>
          !queryNorm ||
          r.uri.toLowerCase().includes(queryNorm) ||
          r.title.toLowerCase().includes(queryNorm)
      ),
    [catalog?.resources, queryNorm]
  );
  const filteredPrompts = useMemo(
    () =>
      (catalog?.prompts || []).filter(
        (p) =>
          !queryNorm ||
          p.name.toLowerCase().includes(queryNorm) ||
          p.title.toLowerCase().includes(queryNorm)
      ),
    [catalog?.prompts, queryNorm]
  );

  const activeTool =
    catalog?.tools.find((t) => t.name === selectedKey) || catalog?.tools[0] || null;
  const activeResource =
    catalog?.resources.find((r) => r.uri === selectedKey) ||
    catalog?.resources[0] ||
    null;
  const activePrompt =
    catalog?.prompts.find((p) => p.name === selectedKey) ||
    catalog?.prompts[0] ||
    null;

  const generatedConfigJson = useMemo(() => {
    if (!catalog) return "{}";
    const baseObj =
      configMode === "uv"
        ? catalog.client_configs.uv_config
        : catalog.client_configs.direct_venv_config;
    const cloned = JSON.parse(JSON.stringify(baseObj)) as {
      mcpServers?: {
        "agents-swarm"?: {
          env?: Record<string, string>;
        };
      };
    };
    if (cloned.mcpServers?.["agents-swarm"]?.env) {
      cloned.mcpServers["agents-swarm"].env.HIVE_MCP_BASE_URL = `http://127.0.0.1:${targetEnvPort}`;
    }
    return JSON.stringify(cloned, null, 2);
  }, [catalog, configMode, targetEnvPort]);

  const activeJsonRpcRequest = useMemo(() => {
    if (!activeTool) return "{}";
    return JSON.stringify(
      {
        jsonrpc: "2.0",
        id: "preview",
        method: "tools/call",
        params: { name: activeTool.name, arguments: formArgs },
      },
      null,
      2
    );
  }, [activeTool, formArgs]);

  const consoleJsonText = useMemo(() => {
    if (!simResult) return "";
    return JSON.stringify(simResult.jsonrpc_response, null, 2);
  }, [simResult]);

  const externalCount = traces.filter(
    (t) => t.source === "external_mcp_client"
  ).length;
  const serverHostPort = catalog?.server.base_url.replace("http://", "") || "127.0.0.1:8090";

  return (
    <section className="hf-mcp-lab" aria-labelledby={`${baseId}-heading`}>
      {/* MINIMAL 1-LINE HEADER */}
      <header className="hf-mcp-topbar">
        <div className="hf-mcp-topbar-left">
          <h1 id={`${baseId}-heading`} className="hf-mcp-title">
            MCP Lab
          </h1>
          <span className="hf-mcp-endpoint-meta">
            stdio · {serverHostPort}
          </span>
        </div>

        <button
          type="button"
          className={`hf-mcp-flow-toggle ${showFlowInfo ? "is-open" : ""}`}
          aria-expanded={showFlowInfo}
          aria-controls={`${baseId}-flow-diagram`}
          onClick={() => setShowFlowInfo((v) => !v)}
        >
          <span>{showFlowInfo ? "Ocultar fluxo" : "Como funciona?"}</span>
        </button>
      </header>

      {/* MAIN TABS (2 CLEAN MODES) */}
      <div className="hf-mcp-tablist" role="tablist" aria-label="Modos do MCP Lab">
        {MAIN_TABS.map((tab, idx) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                mainTabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              className="hf-mcp-tab"
              onClick={() => onTabChange(tab.id)}
              onKeyDown={(e) => handleMainTabKeyDown(e, idx)}
            >
              {tab.label}
              {tab.id === "workbench" && externalCount > 0 && (
                <span className="hf-mcp-tab-count">{externalCount} ext</span>
              )}
            </button>
          );
        })}
      </div>

      {catalogError && (
        <div className="hf-mcp-alert" role="alert">
          Erro ao carregar `/api/mcp/catalog`: {catalogError}
        </div>
      )}

      {loadingCatalog && !catalog ? (
        <div className="hf-mcp-card">Carregando MCP Workbench...</div>
      ) : (
        <>
          {/* TAB 1: WORKBENCH UNIFICADO */}
          <div
            role="tabpanel"
            id={`${baseId}-panel-workbench`}
            aria-labelledby={`${baseId}-tab-workbench`}
            hidden={activeTab !== "workbench"}
            tabIndex={activeTab === "workbench" ? 0 : undefined}
          >
            <div className="hf-mcp-panel-inner">
              {/* COLLAPSIBLE NON-INTERACTIVE ARCHITECTURE DIAGRAM */}
              {showFlowInfo && (
                <div id={`${baseId}-flow-diagram`} className="hf-mcp-pipeline-strip">
                  <div className="hf-mcp-pipeline-nodes">
                    {[
                      {
                        id: "client",
                        icon: "💻",
                        label: "Cliente LLM / IDE",
                        sub: "Claude / Cursor / AGY chama Tool",
                      },
                      {
                        id: "mcp",
                        icon: "⚡",
                        label: "agents-swarm-mcp",
                        sub: "stdio · compacta & mascara segredos",
                      },
                      {
                        id: "fastapi",
                        icon: "🌐",
                        label: "FastAPI Local",
                        sub: `localhost · ${serverHostPort}`,
                      },
                      {
                        id: "honeycomb",
                        icon: "🐝",
                        label: "Honeycomb + Queen",
                        sub: "SQLite WAL · sem /reset-zero",
                      },
                    ].map((node, idx) => (
                      <React.Fragment key={node.id}>
                        <div
                          className={`hf-mcp-pipe-node is-static ${
                            packetPulse ? "is-pulsing" : ""
                          }`}
                        >
                          <span className="hf-mcp-pipe-icon" aria-hidden="true">
                            {node.icon}
                          </span>
                          <span className="hf-mcp-pipe-text">
                            <strong>{node.label}</strong>
                            <span>{node.sub}</span>
                          </span>
                        </div>

                        {idx < 3 && (
                          <svg
                            className={`hf-mcp-pipe-wire ${
                              packetPulse ? "is-pulsing" : ""
                            }`}
                            viewBox="0 0 48 16"
                            aria-hidden="true"
                          >
                            <line
                              x1="2"
                              y1="8"
                              x2="42"
                              y2="8"
                              className="hf-mcp-wire-line"
                            />
                            <polygon points="39,4 47,8 39,12" className="hf-mcp-wire-arrow" />
                            <circle cx="6" cy="8" r="3" className="hf-mcp-wire-packet" />
                          </svg>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}

              {/* 3-COLUMN WORKBENCH */}
              <div className="hf-mcp-workbench-grid">
                {/* COLUMN 1: EXPLORER */}
                <aside className="hf-mcp-col hf-mcp-explorer" aria-label="Explorador MCP">
                  <div className="hf-mcp-col-head">
                    <h2 className="hf-mcp-col-title">Explorador</h2>
                    <span className="hf-mcp-count-badge">
                      {(catalog?.tools.length ?? 0) +
                        (catalog?.resources.length ?? 0) +
                        (catalog?.prompts.length ?? 0)}
                    </span>
                  </div>

                  <label className="visually-hidden" htmlFor={`${baseId}-search`}>
                    Filtrar primitivas MCP
                  </label>
                  <input
                    id={`${baseId}-search`}
                    type="search"
                    className="hf-mcp-search"
                    placeholder="Buscar tool, resource..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />

                  <div className="hf-mcp-explorer-scroll">
                    {filteredTools.length > 0 && (
                      <div className="hf-mcp-group">
                        <div className="hf-mcp-group-label">
                          Tools ({filteredTools.length})
                        </div>
                        {filteredTools.map((tool) => {
                          const isSelected =
                            selectedKind === "tool" && selectedKey === tool.name;
                          return (
                            <button
                              key={tool.name}
                              type="button"
                              className={`hf-mcp-nav-item ${
                                isSelected ? "is-selected" : ""
                              }`}
                              onClick={() => selectTool(tool)}
                            >
                              <code className="hf-mcp-nav-name">{tool.name}</code>
                              <span
                                className={`hf-mcp-micro-badge ${
                                  tool.read_only_hint ? "is-read" : "is-action"
                                }`}
                              >
                                {tool.read_only_hint ? "READ" : "AÇÃO"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {filteredResources.length > 0 && (
                      <div className="hf-mcp-group">
                        <div className="hf-mcp-group-label">
                          Resources ({filteredResources.length})
                        </div>
                        {filteredResources.map((res) => {
                          const isSelected =
                            selectedKind === "resource" && selectedKey === res.uri;
                          return (
                            <button
                              key={res.uri}
                              type="button"
                              className={`hf-mcp-nav-item ${
                                isSelected ? "is-selected" : ""
                              }`}
                              onClick={() => selectResource(res)}
                            >
                              <code className="hf-mcp-nav-name">{res.uri}</code>
                              <span className="hf-mcp-micro-badge is-uri">URI</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {filteredPrompts.length > 0 && (
                      <div className="hf-mcp-group">
                        <div className="hf-mcp-group-label">
                          Prompts ({filteredPrompts.length})
                        </div>
                        {filteredPrompts.map((pr) => {
                          const isSelected =
                            selectedKind === "prompt" && selectedKey === pr.name;
                          return (
                            <button
                              key={pr.name}
                              type="button"
                              className={`hf-mcp-nav-item ${
                                isSelected ? "is-selected" : ""
                              }`}
                              onClick={() => selectPrompt(pr)}
                            >
                              <code className="hf-mcp-nav-name">/{pr.name}</code>
                              <span className="hf-mcp-micro-badge is-prompt">
                                PROMPT
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </aside>

                {/* COLUMN 2: INSPECTOR & RUNNER */}
                <div className="hf-mcp-col hf-mcp-runner">
                  {selectedKind === "tool" && activeTool && (
                    <form
                      className="hf-mcp-runner-form"
                      onSubmit={handleSubmitRunner}
                    >
                      <div className="hf-mcp-runner-head">
                        <div>
                          <div className="hf-mcp-runner-badges">
                            <span
                              className={`hf-mcp-badge ${
                                activeTool.read_only_hint ? "is-read" : "is-action"
                              }`}
                            >
                              {activeTool.read_only_hint ? "READ-ONLY" : "AÇÃO LEVE"}
                            </span>
                            <code className="hf-mcp-route-tag">
                              {activeTool.backend_method} {activeTool.backend_route}
                            </code>
                          </div>
                          <h2 className="hf-mcp-runner-title">
                            <code>{activeTool.name}</code>
                          </h2>
                        </div>

                        <button
                          type="button"
                          className={`hf-mcp-mode-toggle ${
                            rawJsonMode ? "is-active" : ""
                          }`}
                          aria-pressed={rawJsonMode}
                          onClick={() => {
                            if (!rawJsonMode) {
                              setRawArgsText(JSON.stringify(formArgs, null, 2));
                            } else {
                              try {
                                const parsed = JSON.parse(rawArgsText || "{}");
                                if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                                  setFormArgs(parsed as Record<string, unknown>);
                                }
                              } catch {
                                // Keep previous formArgs if raw JSON invalid
                              }
                            }
                            setRawJsonMode((v) => !v);
                          }}
                        >
                          {rawJsonMode ? "Campos Visuais" : "{ } Raw JSON"}
                        </button>
                      </div>

                      <p className="hf-mcp-one-liner">{activeTool.learning_note_pt}</p>

                      {rawJsonMode ? (
                        <div className="hf-field-group">
                          <label
                            className="hf-field-label"
                            htmlFor={`${baseId}-raw-args`}
                          >
                            Argumentos JSON
                          </label>
                          <textarea
                            id={`${baseId}-raw-args`}
                            className="hf-clean-input hf-mcp-textarea"
                            rows={6}
                            value={rawArgsText}
                            onChange={(e) => setRawArgsText(e.target.value)}
                          />
                        </div>
                      ) : (
                        <div className="hf-mcp-schema-fields">
                          {Object.keys(activeTool.input_schema?.properties || {})
                            .length === 0 ? (
                            <div className="hf-mcp-no-args">
                              Sem parâmetros obrigatórios — pronta para executar.
                            </div>
                          ) : (
                            Object.entries(
                              activeTool.input_schema?.properties || {}
                            ).map(([propKey, propDef]) => {
                              const inputId = `${baseId}-arg-${propKey}`;
                              const val = formArgs[propKey];
                              const isGardenField =
                                propKey === "garden_target_id" ||
                                propKey === "garden_id";

                              if (isGardenField && knownGardens.length > 0) {
                                return (
                                  <div key={propKey} className="hf-field-group">
                                    <label className="hf-field-label" htmlFor={inputId}>
                                      {propKey}
                                    </label>
                                    <select
                                      id={inputId}
                                      className="hf-clean-input"
                                      value={String(val ?? "")}
                                      onChange={(e) =>
                                        setFormArgs((prev) => ({
                                          ...prev,
                                          [propKey]: e.target.value,
                                        }))
                                      }
                                    >
                                      {knownGardens.map((g) => {
                                        const optVal =
                                          propKey === "garden_id"
                                            ? g.garden_id
                                            : g.garden_target_id;
                                        return (
                                          <option key={`${g.garden_id}-${optVal}`} value={optVal}>
                                            {g.name} ({optVal})
                                          </option>
                                        );
                                      })}
                                    </select>
                                  </div>
                                );
                              }

                              if (
                                propDef.type === "integer" ||
                                propDef.type === "number"
                              ) {
                                return (
                                  <div key={propKey} className="hf-field-group">
                                    <label className="hf-field-label" htmlFor={inputId}>
                                      {propKey}
                                      {propDef.minimum !== undefined &&
                                        propDef.maximum !== undefined && (
                                          <span className="hf-mcp-range-hint">
                                            {" "}
                                            ({propDef.minimum}–{propDef.maximum})
                                          </span>
                                        )}
                                    </label>
                                    <input
                                      id={inputId}
                                      type="number"
                                      className="hf-clean-input"
                                      min={propDef.minimum}
                                      max={propDef.maximum}
                                      value={String(val ?? propDef.default ?? "")}
                                      onChange={(e) => {
                                        const num = Number(e.target.value);
                                        setFormArgs((prev) => ({
                                          ...prev,
                                          [propKey]: Number.isNaN(num) ? 0 : num,
                                        }));
                                      }}
                                    />
                                  </div>
                                );
                              }

                              return (
                                <div key={propKey} className="hf-field-group">
                                  <label className="hf-field-label" htmlFor={inputId}>
                                    {propKey}
                                  </label>
                                  <input
                                    id={inputId}
                                    type="text"
                                    className="hf-clean-input"
                                    value={String(val ?? propDef.default ?? "")}
                                    onChange={(e) =>
                                      setFormArgs((prev) => ({
                                        ...prev,
                                        [propKey]: e.target.value,
                                      }))
                                    }
                                  />
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}

                      <div className="hf-mcp-runner-cta">
                        <button
                          type="submit"
                          className="hf-cta-btn"
                          disabled={simRunning}
                        >
                          {simRunning ? "Executando..." : "▶ Executar como LLM"}
                        </button>
                        <span className="hf-mcp-cta-hint">
                          Simula uma chamada <code>tools/call</code> e exibe o retorno ao lado.
                        </span>
                      </div>

                      {simError && (
                        <div className="hf-mcp-alert" role="alert">
                          {simError}
                        </div>
                      )}

                      <details className="hf-mcp-details">
                        <summary>Ver JSON-RPC Request &amp; Input Schema</summary>
                        <pre className="hf-mcp-pre hf-mcp-pre-compact">
                          <code>{activeJsonRpcRequest}</code>
                        </pre>
                        <pre className="hf-mcp-pre hf-mcp-pre-compact">
                          <code>
                            {JSON.stringify(activeTool.input_schema, null, 2)}
                          </code>
                        </pre>
                      </details>

                      <div className="hf-mcp-guardrail-strip">
                        <span>✓ Compactado para LLM</span>
                        <span>✓ Segredos mascarados</span>
                        {!activeTool.read_only_hint && (
                          <span>✓ Limites clamped</span>
                        )}
                      </div>
                    </form>
                  )}

                  {selectedKind === "resource" && activeResource && (() => {
                    const isTemplate = activeResource.uri.includes("{garden_target_id}");
                    const resolvedUri = isTemplate
                      ? activeResource.uri.replace(
                          "{garden_target_id}",
                          resourceTargetId.trim() || "sandbox"
                        )
                      : activeResource.uri;
                    return (
                      <div className="hf-mcp-runner-form">
                        <div className="hf-mcp-runner-badges">
                          <span className="hf-mcp-badge is-resource">RESOURCE</span>
                          <code className="hf-mcp-route-tag">
                            {activeResource.backend_route}
                          </code>
                        </div>
                        <h2 className="hf-mcp-runner-title">
                          <code>{activeResource.uri}</code>
                        </h2>
                        <p className="hf-mcp-one-liner">
                          {activeResource.learning_note_pt}
                        </p>

                        {isTemplate && (
                          <div className="hf-field-group">
                            <label
                              className="hf-field-label"
                              htmlFor={`${baseId}-res-target`}
                            >
                              garden_target_id
                            </label>
                            {knownGardens.length > 0 ? (
                              <select
                                id={`${baseId}-res-target`}
                                className="hf-clean-input"
                                value={resourceTargetId}
                                onChange={(e) => setResourceTargetId(e.target.value)}
                              >
                                {knownGardens.map((g) => (
                                  <option
                                    key={`${g.garden_id}-${g.garden_target_id}`}
                                    value={g.garden_target_id}
                                  >
                                    {g.name} ({g.garden_target_id})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                id={`${baseId}-res-target`}
                                type="text"
                                className="hf-clean-input"
                                value={resourceTargetId}
                                onChange={(e) => setResourceTargetId(e.target.value)}
                              />
                            )}
                          </div>
                        )}

                        <div className="hf-mcp-detail-kv">
                          <span>
                            <strong>MIME:</strong> <code>{activeResource.mime_type}</code>
                          </span>
                          <span>
                            <strong>URI:</strong> <code>{resolvedUri}</code>
                          </span>
                        </div>

                        <div className="hf-mcp-runner-cta">
                          <button
                            type="button"
                            className="hf-cta-btn"
                            disabled={simRunning}
                            onClick={() => void runResource(resolvedUri)}
                          >
                            {simRunning ? "Lendo..." : "▶ Ler Resource como LLM"}
                          </button>
                          <span className="hf-mcp-cta-hint">
                            Simula <code>resources/read</code> sem alterar o sistema.
                          </span>
                        </div>

                        {simError && (
                          <div className="hf-mcp-alert" role="alert">
                            {simError}
                          </div>
                        )}

                        <div className="hf-mcp-guardrail-strip">
                          <span>✓ Leitura passiva (sem efeitos colaterais)</span>
                        </div>
                      </div>
                    );
                  })()}

                  {selectedKind === "prompt" && activePrompt && (
                    <div className="hf-mcp-runner-form">
                      <div className="hf-mcp-runner-badges">
                        <span className="hf-mcp-badge is-prompt">PROMPT</span>
                      </div>
                      <h2 className="hf-mcp-runner-title">
                        <code>/{activePrompt.name}</code>
                      </h2>
                      <p className="hf-mcp-one-liner">
                        {activePrompt.learning_note_pt}
                      </p>
                      <pre className="hf-mcp-pre hf-mcp-pre-compact">
                        <code>
                          {JSON.stringify(activePrompt.arguments, null, 2)}
                        </code>
                      </pre>
                      <div className="hf-mcp-guardrail-strip">
                        <span>✓ Roteiro acionado via /{activePrompt.name} na IDE</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* COLUMN 3: DARK STUDIO CONSOLE */}
                <div className="hf-mcp-col hf-mcp-console">
                  <div className="hf-mcp-console-head">
                    <div
                      className="hf-mcp-console-tabs"
                      role="tablist"
                      aria-label="Saída do Console MCP"
                    >
                      <button
                        ref={(el) => {
                          consoleTabRefs.current[0] = el;
                        }}
                        type="button"
                        role="tab"
                        id={`${baseId}-ctab-response`}
                        aria-selected={consoleTab === "response"}
                        tabIndex={consoleTab === "response" ? 0 : -1}
                        className="hf-mcp-console-tab"
                        onClick={() => setConsoleTab("response")}
                        onKeyDown={(e) => handleConsoleTabKeyDown(e, 0)}
                      >
                        Última Resposta
                      </button>
                      <button
                        ref={(el) => {
                          consoleTabRefs.current[1] = el;
                        }}
                        type="button"
                        role="tab"
                        id={`${baseId}-ctab-traces`}
                        aria-selected={consoleTab === "traces"}
                        tabIndex={consoleTab === "traces" ? 0 : -1}
                        className="hf-mcp-console-tab"
                        onClick={() => setConsoleTab("traces")}
                        onKeyDown={(e) => handleConsoleTabKeyDown(e, 1)}
                      >
                        Monitor Ao Vivo ({traces.length})
                      </button>
                    </div>

                    {consoleTab === "response" && simResult && (
                      <CopyTextButton
                        text={consoleJsonText}
                        label="Copiar"
                        ariaLabel="Copiar JSON-RPC Response"
                        dark
                      />
                    )}
                    {consoleTab === "traces" && (
                      <button
                        type="button"
                        className="hf-mcp-dark-refresh"
                        onClick={() => void fetchTraces()}
                      >
                        Atualizar
                      </button>
                    )}
                  </div>

                  {/* CONSOLE TAB: RESPONSE */}
                  <div
                    role="tabpanel"
                    aria-labelledby={`${baseId}-ctab-response`}
                    hidden={consoleTab !== "response"}
                    className="hf-mcp-console-body-wrap"
                  >
                    {simResult ? (
                      <div className="hf-mcp-console-panel">
                        <div className="hf-mcp-console-metrics">
                          <span className="is-ok">200 OK</span>
                          <code className="hf-mcp-metric-name">{simResult.trace.name}</code>
                          <span>{simResult.latency_ms} ms</span>
                          <span>{simResult.compacted_bytes} B</span>
                          <span>~{simResult.estimated_tokens} tokens</span>
                        </div>
                        <pre className="hf-mcp-console-pre">
                          <code>{consoleJsonText}</code>
                        </pre>
                      </div>
                    ) : (
                      <div className="hf-mcp-console-empty">
                        <span className="hf-mcp-console-prompt-mark">$</span>
                        <span>
                          Selecione uma Tool ou Resource à esquerda e clique em{" "}
                          <strong>▶ Executar / Ler como LLM</strong> para ver o JSON exato
                          que a IA recebe.
                        </span>
                      </div>
                    )}
                  </div>

                  {/* CONSOLE TAB: LIVE TRACES */}
                  <div
                    role="tabpanel"
                    aria-labelledby={`${baseId}-ctab-traces`}
                    hidden={consoleTab !== "traces"}
                    className="hf-mcp-console-body-wrap"
                  >
                    <div className="hf-mcp-console-panel">
                      <div className="hf-mcp-console-legend">
                        <span>
                          <strong>SIM</strong> = teste local na UI
                        </span>
                        <span>·</span>
                        <span>
                          <strong>IDE</strong> = chamadas reais (Antigravity / Claude / Cursor)
                        </span>
                      </div>
                      {traces.length === 0 ? (
                        <div className="hf-mcp-console-empty">
                          <span>
                            Nenhuma chamada registrada ainda. Execute um teste ao lado ou
                            use uma IDE conectada.
                          </span>
                        </div>
                      ) : (
                        <ul className="hf-mcp-trace-stream">
                          {traces.map((tr) => (
                            <li key={tr.id} className="hf-mcp-trace-line">
                              <span
                                className={`hf-mcp-trace-src ${
                                  tr.source === "external_mcp_client"
                                    ? "is-ext"
                                    : "is-sim"
                                }`}
                              >
                                {tr.source === "external_mcp_client" ? "IDE" : "SIM"}
                              </span>
                              <code className="hf-mcp-trace-name">{tr.name}</code>
                              <span className="hf-mcp-trace-meta">
                                {tr.status_code} · {tr.latency_ms}ms
                                {tr.response_bytes != null
                                  ? ` · ${tr.response_bytes}B`
                                  : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* TAB 2: CONEXÃO & SEGURANÇA */}
          <div
            role="tabpanel"
            id={`${baseId}-panel-setup`}
            aria-labelledby={`${baseId}-tab-setup`}
            hidden={activeTab !== "setup"}
            tabIndex={activeTab === "setup" ? 0 : undefined}
          >
            <div className="hf-mcp-panel-inner">
              <div className="hf-mcp-grid-2">
                {/* LEFT: CONNECT IDE */}
                <div className="hf-mcp-card">
                  <div className="hf-mcp-code-head">
                    <div>
                      <h2 className="hf-mcp-h2">Conectar Cliente MCP Local</h2>
                      <p className="hf-mcp-muted">
                        Servidores MCP stdio não ficam abertos numa porta: a IDE inicia o
                        processo usando este JSON. {IDE_HINTS[idePreset].hint}
                      </p>
                    </div>
                    <CopyTextButton
                      text={generatedConfigJson}
                      label="Copiar JSON"
                      ariaLabel="Copiar configuração JSON do servidor MCP"
                    />
                  </div>

                  <div className="hf-mcp-filter-row">
                    {(Object.keys(IDE_HINTS) as IdePresetId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={`hf-chip ${idePreset === id ? "is-active" : ""}`}
                        aria-pressed={idePreset === id}
                        onClick={() => setIdePreset(id)}
                      >
                        {IDE_HINTS[id].label}
                      </button>
                    ))}
                  </div>

                  <div className="hf-mcp-filter-row">
                    <button
                      type="button"
                      className={`hf-chip ${configMode === "uv" ? "is-active" : ""}`}
                      aria-pressed={configMode === "uv"}
                      onClick={() => setConfigMode("uv")}
                    >
                      Via uv
                    </button>
                    <button
                      type="button"
                      className={`hf-chip ${configMode === "venv" ? "is-active" : ""}`}
                      aria-pressed={configMode === "venv"}
                      onClick={() => setConfigMode("venv")}
                    >
                      Binário .venv
                    </button>
                    <button
                      type="button"
                      className={`hf-chip ${targetEnvPort === "8090" ? "is-active" : ""}`}
                      aria-pressed={targetEnvPort === "8090"}
                      onClick={() => setTargetEnvPort("8090")}
                    >
                      Stable :8090
                    </button>
                    <button
                      type="button"
                      className={`hf-chip ${targetEnvPort === "8091" ? "is-active" : ""}`}
                      aria-pressed={targetEnvPort === "8091"}
                      onClick={() => setTargetEnvPort("8091")}
                    >
                      Playground :8091
                    </button>
                  </div>

                  <pre className="hf-mcp-pre">
                    <code>{generatedConfigJson}</code>
                  </pre>
                </div>

                {/* RIGHT: SECURITY MATRIX */}
                <div className="hf-mcp-card">
                  <h2 className="hf-mcp-h2">Matriz de Guardrails &amp; Rotas</h2>
                  <p className="hf-mcp-muted">
                    Segredos mascarados, respostas externas isoladas e rotas destrutivas bloqueadas.
                  </p>

                  <div className="hf-mcp-table-wrap">
                    <table className="hf-mcp-table">
                      <caption>Rotas explicitamente bloqueadas no MCP</caption>
                      <thead>
                        <tr>
                          <th scope="col">Rota Bloqueada</th>
                          <th scope="col">Risco</th>
                          <th scope="col">Motivo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {catalog?.blocked_routes.map((blk) => (
                          <tr key={blk.route}>
                            <td>
                              <code>
                                {blk.method} {blk.route}
                              </code>
                            </td>
                            <td>
                              <span className="hf-mcp-badge is-blocked">
                                {blk.risk_level}
                              </span>
                            </td>
                            <td>{blk.reason_pt}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
