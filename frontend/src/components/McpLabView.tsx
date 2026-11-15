import React, { useCallback, useEffect, useId, useRef, useState } from "react";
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
  input_schema: Record<string, unknown>;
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
  tool: McpToolItem;
  jsonrpc_request: Record<string, unknown>;
  jsonrpc_response: Record<string, unknown>;
  compacted_bytes: number;
  estimated_tokens: number;
  latency_ms: number;
  trace: McpTraceItem;
}

interface McpLabViewProps {
  activeTab: McpLabTabId;
  onTabChange: (tab: McpLabTabId) => void;
  appVersion: string;
}

const LAB_TABS: Array<{ id: McpLabTabId; label: string }> = [
  { id: "overview", label: "Arquitetura" },
  { id: "catalog", label: "Anatomia & Catálogo" },
  { id: "simulator", label: "Simulador LLM" },
  { id: "traces", label: "Raio-X Ao Vivo" },
  { id: "setup", label: "Conectar & Segurança" },
];

type ArchNodeId = "client" | "mcp" | "fastapi" | "honeycomb";

const ARCH_NODE_INFO: Record<
  ArchNodeId,
  { title: string; subtitle: string; explanation: string }
> = {
  client: {
    title: "1. Cliente MCP (Antigravity / Claude / Cursor)",
    subtitle: "Onde você conversa em linguagem natural",
    explanation:
      "O cliente descobre as Tools, Resources e Prompts via JSON-RPC 2.0. Quando você pergunta algo sobre o enxame, a LLM decide qual tool chamar e envia os argumentos para o servidor MCP local.",
  },
  mcp: {
    title: "2. agents-swarm-mcp (Transporte stdio)",
    subtitle: "Processo local sob demanda — sem Docker",
    explanation:
      "Roda localmente via stdin/stdout. Ele compacta snapshots longos para economizar tokens, mascara segredos e marca respostas externas como dados não confiáveis (defesa contra Indirect Prompt Injection). Todo log vai para stderr para nunca corromper o stdout JSON-RPC.",
  },
  fastapi: {
    title: "3. FastAPI Hive Server (:8090 ou :8091)",
    subtitle: "Ponte HTTP local via httpx",
    explanation:
      "Por que o MCP fala com a API HTTP em vez de abrir o SQLite direto? Porque QueenController e os Scouts em execução mantêm estado em memória no processo FastAPI. Passar por HTTP evita conflito de estado e ainda alimenta este Raio-X Ao Vivo.",
  },
  honeycomb: {
    title: "4. Honeycomb Ledger & Queen",
    subtitle: "SQLite WAL + Orquestração Estigmérgica",
    explanation:
      "As leituras e ações leves (start/stop/step) operam sobre o mesmo cofre Honeycomb usado pela interface web, com rotas destrutivas (/reset-zero, /panic, POST /settings) bloqueadas fora do alcance da LLM.",
  },
};

function CopyTextButton({
  text,
  label,
  ariaLabel,
}: {
  text: string;
  label: string;
  ariaLabel: string;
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
    const baseMsg = ok ? "Copiado" : "Falha ao copiar";
    const nextMsg = baseMsg === lastMsgRef.current ? `${baseMsg}\u00A0` : baseMsg;
    lastMsgRef.current = baseMsg;
    setStatus(ok ? "copied" : "failed");
    setAnnouncement(nextMsg);
    timerRef.current = window.setTimeout(() => {
      setStatus("idle");
      setAnnouncement("");
    }, 2200);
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
        className="hf-mcp-copy-btn"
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
      <span className="hf-mcp-copy-status" role="status">
        {announcement}
      </span>
    </span>
  );
}

export const McpLabView: React.FC<McpLabViewProps> = ({
  activeTab,
  onTabChange,
  appVersion,
}) => {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [catalog, setCatalog] = useState<McpCatalogPayload | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedArchNode, setSelectedArchNode] = useState<ArchNodeId>("mcp");
  const [primitiveFilter, setPrimitiveFilter] = useState<
    "all" | "tools" | "resources" | "prompts"
  >("all");
  const [selectedToolName, setSelectedToolName] = useState<string>("get_hive_overview");
  const [selectedResourceUri, setSelectedResourceUri] = useState<string>("hive://snapshot");
  const [selectedPromptName, setSelectedPromptName] = useState<string>("diagnose_garden");
  const [selectedKind, setSelectedKind] = useState<"tool" | "resource" | "prompt">("tool");

  // Simulator state
  const [simToolName, setSimToolName] = useState<string>("get_hive_overview");
  const [simArgsText, setSimArgsText] = useState<string>(
    JSON.stringify({ max_turns: 6, max_logs: 8 }, null, 2)
  );
  const [simRunning, setSimRunning] = useState<boolean>(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<McpSimulateResult | null>(null);

  // Traces state
  const [traces, setTraces] = useState<McpTraceItem[]>([]);
  const [configMode, setConfigMode] = useState<"uv" | "venv">("uv");
  const [targetEnvPort, setTargetEnvPort] = useState<"8090" | "8091">("8090");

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
        setTraces(data.traces);
      }
    } catch {
      // Ignore transient errors during background polling
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    if (activeTab !== "traces" && activeTab !== "overview") return;
    const timer = window.setInterval(() => {
      void fetchTraces();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeTab, fetchTraces]);

  const handleSelectSimTool = (name: string) => {
    setSimToolName(name);
    setSimError(null);
    const tool = catalog?.tools.find((t) => t.name === name);
    if (tool) {
      setSimArgsText(JSON.stringify(tool.example_args || {}, null, 2));
    }
  };

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimError(null);
    let parsedArgs: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(simArgsText.trim() || "{}");
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("Os argumentos JSON devem ser um objeto { ... }.");
      }
      parsedArgs = parsed as Record<string, unknown>;
    } catch (err) {
      setSimError(
        err instanceof Error ? err.message : "JSON inválido nos argumentos."
      );
      return;
    }

    setSimRunning(true);
    try {
      const res = await fetch("/api/mcp/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool_name: simToolName,
          arguments: parsedArgs,
        }),
      });
      const data = (await res.json()) as McpSimulateResult & { detail?: string };
      if (!res.ok) {
        throw new Error(data.detail || `Erro HTTP ${res.status}`);
      }
      setSimResult(data);
      setTraces((prev) => [data.trace, ...prev].slice(0, 60));
    } catch (err) {
      setSimError(
        err instanceof Error ? err.message : "Falha ao simular tool MCP."
      );
    } finally {
      setSimRunning(false);
    }
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") {
      nextIdx = (idx + 1) % LAB_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIdx = (idx - 1 + LAB_TABS.length) % LAB_TABS.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = LAB_TABS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = LAB_TABS[nextIdx];
      onTabChange(targetTab.id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const readOnlyCount =
    catalog?.tools.filter((t) => t.category === "read_only").length ?? 0;
  const controlCount =
    catalog?.tools.filter((t) => t.category !== "read_only").length ?? 0;
  const externalTraceCount = traces.filter(
    (t) => t.source === "external_mcp_client"
  ).length;

  const activeTool =
    catalog?.tools.find((t) => t.name === selectedToolName) || catalog?.tools[0];
  const activeResource =
    catalog?.resources.find((r) => r.uri === selectedResourceUri) ||
    catalog?.resources[0];
  const activePrompt =
    catalog?.prompts.find((p) => p.name === selectedPromptName) ||
    catalog?.prompts[0];

  const generatedConfigJson = React.useMemo(() => {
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

  const activeArchInfo = ARCH_NODE_INFO[selectedArchNode];

  return (
    <section className="hf-mcp-lab" aria-labelledby={`${baseId}-heading`}>
      <header className="hf-screen-header hf-mcp-header">
        <div>
          <div className="hf-mcp-eyebrow">
            <span>Model Context Protocol · Local stdio</span>
            <span className="hf-mcp-pill-ok">
              v{catalog?.server.version || appVersion}
            </span>
          </div>
          <h1 id={`${baseId}-heading`} className="hf-display-title">
            MCP Lab
          </h1>
          <p className="hf-mcp-subtitle">
            Laboratório visual para operar, simular e inspecionar em tempo real como IDEs e LLMs
            conversam com o Agents Swarm via MCP local.
          </p>
        </div>

        <div className="hf-mcp-kpis">
          <div className="hf-mcp-kpi">
            <span className="hf-mcp-kpi-label">Resources</span>
            <strong className="hf-mcp-kpi-value">
              {catalog?.resources.length ?? 5}
            </strong>
          </div>
          <div className="hf-mcp-kpi">
            <span className="hf-mcp-kpi-label">Tools (Read / Control)</span>
            <strong className="hf-mcp-kpi-value">
              {readOnlyCount} / {controlCount}
            </strong>
          </div>
          <div className="hf-mcp-kpi">
            <span className="hf-mcp-kpi-label">Chamadas Externas</span>
            <strong className="hf-mcp-kpi-value">{externalTraceCount}</strong>
          </div>
        </div>
      </header>

      <div
        className="hf-mcp-tablist"
        role="tablist"
        aria-label="Seções do MCP Lab"
      >
        {LAB_TABS.map((tab, idx) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              className="hf-mcp-tab"
              onClick={() => onTabChange(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {tab.label}
              {tab.id === "traces" && traces.length > 0 && (
                <span className="hf-mcp-tab-count">{traces.length}</span>
              )}
            </button>
          );
        })}
      </div>

      {catalogError && (
        <div className="hf-mcp-alert" role="alert">
          Não foi possível carregar `/api/mcp/catalog`: {catalogError}
        </div>
      )}

      {loadingCatalog && !catalog ? (
        <div className="hf-mcp-card">Carregando catálogo MCP...</div>
      ) : (
        <>
          {/* TAB 1: ARQUITETURA */}
          <div
            role="tabpanel"
            id={`${baseId}-panel-overview`}
            aria-labelledby={`${baseId}-tab-overview`}
            hidden={activeTab !== "overview"}
            tabIndex={activeTab === "overview" ? 0 : undefined}
          >
            <div className="hf-mcp-panel-inner">
              <div className="hf-mcp-card">
                <h2 className="hf-mcp-h2">
                  Mapa Vivo da Arquitetura (Clique em cada etapa para aprender)
                </h2>
                <p className="hf-mcp-muted">
                  O servidor MCP local roda sem Docker e sem abrir portas externas. Ele traduz
                  chamadas JSON-RPC (`stdio`) de uma IDE/LLM para a API HTTP local do enxame.
                </p>

                <div className="hf-mcp-arch-flow">
                  {(
                    [
                      { id: "client", title: "Cliente MCP", sub: "Antigravity / Claude / Cursor" },
                      { id: "mcp", title: "agents-swarm-mcp", sub: "stdio JSON-RPC · Guardrails" },
                      { id: "fastapi", title: "FastAPI Local", sub: catalog?.server.base_url || "http://127.0.0.1:8090" },
                      { id: "honeycomb", title: "Honeycomb + Queen", sub: "SQLite WAL & Scouts" },
                    ] as Array<{ id: ArchNodeId; title: string; sub: string }>
                  ).map((node, i) => (
                    <React.Fragment key={node.id}>
                      <button
                        type="button"
                        className={`hf-mcp-arch-node ${
                          selectedArchNode === node.id ? "is-selected" : ""
                        }`}
                        aria-pressed={selectedArchNode === node.id}
                        onClick={() => setSelectedArchNode(node.id)}
                      >
                        <span className="hf-mcp-arch-title">{node.title}</span>
                        <span className="hf-mcp-arch-sub">{node.sub}</span>
                      </button>
                      {i < 3 && (
                        <span className="hf-mcp-arch-arrow" aria-hidden="true">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </div>

                <div className="hf-mcp-detail-box">
                  <h3 className="hf-mcp-h3">{activeArchInfo.title}</h3>
                  <div className="hf-mcp-detail-sub">{activeArchInfo.subtitle}</div>
                  <p className="hf-mcp-detail-body">{activeArchInfo.explanation}</p>
                </div>
              </div>

              <div className="hf-mcp-grid-2">
                <div className="hf-mcp-card">
                  <h2 className="hf-mcp-h2">O que você consolida na prática</h2>
                  <ul className="hf-mcp-list">
                    <li>
                      <strong>Resources vs. Tools vs. Prompts:</strong> contexto passivo, ações
                      executáveis e roteiros reutilizáveis.
                    </li>
                    <li>
                      <strong>Compactação de Contexto:</strong> por que o MCP resume{" "}
                      <code>HiveSnapshot</code> e <code>DiagnosticReport</code> antes de enviar à LLM.
                    </li>
                    <li>
                      <strong>Indirect Prompt Injection:</strong> isolamento de respostas externas
                      dos alvos em envelopes <code>untrusted_external_data</code>.
                    </li>
                    <li>
                      <strong>Separação de Privilégios:</strong> leitura livre + controle leve
                      limitado, mantendo rotas destrutivas fora do MCP.
                    </li>
                  </ul>
                </div>

                <div className="hf-mcp-card">
                  <h2 className="hf-mcp-h2">Primeiros Passos Recomendados</h2>
                  <ol className="hf-mcp-list">
                    <li>
                      Explore a aba <strong>Anatomia &amp; Catálogo</strong> para ver os schemas reais.
                    </li>
                    <li>
                      Rode uma chamada na aba <strong>Simulador LLM</strong> para ver o JSON-RPC real.
                    </li>
                    <li>
                      Copie a configuração na aba <strong>Conectar &amp; Segurança</strong> e plugue no
                      Claude/Cursor/Antigravity.
                    </li>
                    <li>
                      Converse com o cliente externo e observe as chamadas aparecerem ao vivo no{" "}
                      <strong>Raio-X Ao Vivo</strong>.
                    </li>
                  </ol>
                </div>
              </div>
            </div>
          </div>

          {/* TAB 2: ANATOMIA & CATÁLOGO */}
          <div
            role="tabpanel"
            id={`${baseId}-panel-catalog`}
            aria-labelledby={`${baseId}-tab-catalog`}
            hidden={activeTab !== "catalog"}
            tabIndex={activeTab === "catalog" ? 0 : undefined}
          >
            <div className="hf-mcp-panel-inner">
              <div className="hf-mcp-filter-row">
                {(
                  [
                    { id: "all", label: "Tudo" },
                    { id: "tools", label: `Tools (${catalog?.tools.length ?? 0})` },
                    { id: "resources", label: `Resources (${catalog?.resources.length ?? 0})` },
                    { id: "prompts", label: `Prompts (${catalog?.prompts.length ?? 0})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`hf-chip ${primitiveFilter === item.id ? "is-active" : ""}`}
                    aria-pressed={primitiveFilter === item.id}
                    onClick={() => setPrimitiveFilter(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="hf-mcp-grid-catalog">
                <div className="hf-mcp-card hf-mcp-list-col">
                  {(primitiveFilter === "all" || primitiveFilter === "tools") && (
                    <div className="hf-mcp-group">
                      <h2 className="hf-mcp-h2">Tools (Ações que a LLM invoca)</h2>
                      <div className="hf-mcp-items">
                        {catalog?.tools.map((tool) => {
                          const active =
                            selectedKind === "tool" && selectedToolName === tool.name;
                          return (
                            <button
                              key={tool.name}
                              type="button"
                              className={`hf-mcp-item-btn ${active ? "is-selected" : ""}`}
                              onClick={() => {
                                setSelectedKind("tool");
                                setSelectedToolName(tool.name);
                              }}
                            >
                              <span className="hf-mcp-item-top">
                                <code>{tool.name}</code>
                                <span
                                  className={`hf-mcp-badge ${
                                    tool.read_only_hint ? "is-read" : "is-action"
                                  }`}
                                >
                                  {tool.read_only_hint ? "READ-ONLY" : "AÇÃO LEVE"}
                                </span>
                              </span>
                              <span className="hf-mcp-item-desc">{tool.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(primitiveFilter === "all" || primitiveFilter === "resources") && (
                    <div className="hf-mcp-group">
                      <h2 className="hf-mcp-h2">Resources (Contexto Passivo)</h2>
                      <div className="hf-mcp-items">
                        {catalog?.resources.map((res) => {
                          const active =
                            selectedKind === "resource" &&
                            selectedResourceUri === res.uri;
                          return (
                            <button
                              key={res.uri}
                              type="button"
                              className={`hf-mcp-item-btn ${active ? "is-selected" : ""}`}
                              onClick={() => {
                                setSelectedKind("resource");
                                setSelectedResourceUri(res.uri);
                              }}
                            >
                              <span className="hf-mcp-item-top">
                                <code>{res.uri}</code>
                                <span className="hf-mcp-badge is-resource">RESOURCE</span>
                              </span>
                              <span className="hf-mcp-item-desc">{res.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(primitiveFilter === "all" || primitiveFilter === "prompts") && (
                    <div className="hf-mcp-group">
                      <h2 className="hf-mcp-h2">Prompts (Roteiros Prontos)</h2>
                      <div className="hf-mcp-items">
                        {catalog?.prompts.map((pr) => {
                          const active =
                            selectedKind === "prompt" && selectedPromptName === pr.name;
                          return (
                            <button
                              key={pr.name}
                              type="button"
                              className={`hf-mcp-item-btn ${active ? "is-selected" : ""}`}
                              onClick={() => {
                                setSelectedKind("prompt");
                                setSelectedPromptName(pr.name);
                              }}
                            >
                              <span className="hf-mcp-item-top">
                                <code>/{pr.name}</code>
                                <span className="hf-mcp-badge is-prompt">PROMPT</span>
                              </span>
                              <span className="hf-mcp-item-desc">{pr.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="hf-mcp-card hf-mcp-inspector-col">
                  {selectedKind === "tool" && activeTool && (
                    <>
                      <div className="hf-mcp-inspector-head">
                        <h2 className="hf-mcp-h2">
                          <code>{activeTool.name}</code>
                        </h2>
                        <span
                          className={`hf-mcp-badge ${
                            activeTool.read_only_hint ? "is-read" : "is-action"
                          }`}
                        >
                          {activeTool.read_only_hint ? "READ-ONLY" : "AÇÃO LEVE"}
                        </span>
                      </div>
                      <p>{activeTool.description}</p>
                      <div className="hf-mcp-note-box">
                        <strong>Por que existe / Conceito MCP:</strong>{" "}
                        {activeTool.learning_note_pt}
                      </div>
                      <div className="hf-mcp-meta-row">
                        <span>
                          <strong>Rota FastAPI:</strong>{" "}
                          <code>
                            {activeTool.backend_method} {activeTool.backend_route}
                          </code>
                        </span>
                        <span>
                          <strong>Idempotente:</strong>{" "}
                          {activeTool.idempotent_hint ? "Sim" : "Não"}
                        </span>
                      </div>
                      <h3 className="hf-mcp-h3">Input Schema (o que a LLM enxerga)</h3>
                      <pre className="hf-mcp-pre">
                        <code>{JSON.stringify(activeTool.input_schema, null, 2)}</code>
                      </pre>
                      <button
                        type="button"
                        className="hf-cta-btn"
                        onClick={() => {
                          handleSelectSimTool(activeTool.name);
                          onTabChange("simulator");
                        }}
                      >
                        Abrir no Simulador LLM →
                      </button>
                    </>
                  )}

                  {selectedKind === "resource" && activeResource && (
                    <>
                      <div className="hf-mcp-inspector-head">
                        <h2 className="hf-mcp-h2">
                          <code>{activeResource.uri}</code>
                        </h2>
                        <span className="hf-mcp-badge is-resource">RESOURCE</span>
                      </div>
                      <p>{activeResource.description}</p>
                      <div className="hf-mcp-note-box">
                        <strong>Conceito MCP:</strong> {activeResource.learning_note_pt}
                      </div>
                      <div className="hf-mcp-meta-row">
                        <span>
                          <strong>Rota FastAPI:</strong>{" "}
                          <code>{activeResource.backend_route}</code>
                        </span>
                        <span>
                          <strong>MIME:</strong> <code>{activeResource.mime_type}</code>
                        </span>
                      </div>
                    </>
                  )}

                  {selectedKind === "prompt" && activePrompt && (
                    <>
                      <div className="hf-mcp-inspector-head">
                        <h2 className="hf-mcp-h2">
                          <code>/{activePrompt.name}</code>
                        </h2>
                        <span className="hf-mcp-badge is-prompt">PROMPT</span>
                      </div>
                      <p>{activePrompt.description}</p>
                      <div className="hf-mcp-note-box">
                        <strong>Conceito MCP:</strong> {activePrompt.learning_note_pt}
                      </div>
                      <h3 className="hf-mcp-h3">Argumentos</h3>
                      <pre className="hf-mcp-pre">
                        <code>{JSON.stringify(activePrompt.arguments, null, 2)}</code>
                      </pre>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* TAB 3: SIMULADOR LLM */}
          <div
            role="tabpanel"
            id={`${baseId}-panel-simulator`}
            aria-labelledby={`${baseId}-tab-simulator`}
            hidden={activeTab !== "simulator"}
            tabIndex={activeTab === "simulator" ? 0 : undefined}
          >
            <div className="hf-mcp-panel-inner">
              <form className="hf-mcp-card" onSubmit={(e) => void handleRunSimulation(e)}>
                <h2 className="hf-mcp-h2">Simulador: Executar Tool como uma LLM</h2>
                <p className="hf-mcp-muted">
                  Executa a mesma camada de validação, compactação e sanitização do{" "}
                  <code>agents-swarm-mcp</code> contra o servidor local em execução.
                </p>

                <div className="hf-mcp-sim-form">
                  <div className="hf-field-group">
                    <label className="hf-field-label" htmlFor={`${baseId}-sim-tool`}>
                      Tool MCP
                    </label>
                    <select
                      id={`${baseId}-sim-tool`}
                      className="hf-clean-input"
                      value={simToolName}
                      onChange={(e) => handleSelectSimTool(e.target.value)}
                    >
                      {catalog?.tools.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name} ({t.read_only_hint ? "Read-Only" : "Ação Leve"})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="hf-field-group">
                    <label className="hf-field-label" htmlFor={`${baseId}-sim-args`}>
                      Argumentos JSON (<code>params.arguments</code>)
                    </label>
                    <textarea
                      id={`${baseId}-sim-args`}
                      className="hf-clean-input hf-mcp-textarea"
                      rows={4}
                      value={simArgsText}
                      onChange={(e) => setSimArgsText(e.target.value)}
                    />
                  </div>
                </div>

                <div className="hf-mcp-sim-actions">
                  <button
                    type="submit"
                    className="hf-cta-btn"
                    disabled={simRunning}
                  >
                    {simRunning ? "Executando..." : "Executar Tool MCP"}
                  </button>
                  {simResult && (
                    <span className="hf-mcp-sim-stats">
                      <strong>{simResult.latency_ms} ms</strong> ·{" "}
                      <strong>{simResult.compacted_bytes} bytes</strong> · ~
                      <strong>{simResult.estimated_tokens} tokens</strong>
                    </span>
                  )}
                </div>

                {simError && (
                  <div className="hf-mcp-alert" role="alert">
                    {simError}
                  </div>
                )}
              </form>

              {simResult && (
                <div className="hf-mcp-grid-2">
                  <div className="hf-mcp-card">
                    <div className="hf-mcp-code-head">
                      <h3 className="hf-mcp-h3">JSON-RPC Request (IDE → MCP)</h3>
                      <CopyTextButton
                        text={JSON.stringify(simResult.jsonrpc_request, null, 2)}
                        label="Copiar"
                        ariaLabel="Copiar JSON-RPC Request"
                      />
                    </div>
                    <pre className="hf-mcp-pre">
                      <code>
                        {JSON.stringify(simResult.jsonrpc_request, null, 2)}
                      </code>
                    </pre>
                    <div className="hf-mcp-note-box">
                      <strong>Nota didática:</strong> {simResult.tool.learning_note_pt}
                    </div>
                  </div>

                  <div className="hf-mcp-card">
                    <div className="hf-mcp-code-head">
                      <h3 className="hf-mcp-h3">JSON-RPC Response (MCP → LLM)</h3>
                      <CopyTextButton
                        text={JSON.stringify(simResult.jsonrpc_response, null, 2)}
                        label="Copiar"
                        ariaLabel="Copiar JSON-RPC Response"
                      />
                    </div>
                    <pre className="hf-mcp-pre hf-mcp-pre-tall">
                      <code>
                        {JSON.stringify(simResult.jsonrpc_response, null, 2)}
                      </code>
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* TAB 4: RAIO-X AO VIVO */}
          <div
            role="tabpanel"
            id={`${baseId}-panel-traces`}
            aria-labelledby={`${baseId}-tab-traces`}
            hidden={activeTab !== "traces"}
            tabIndex={activeTab === "traces" ? 0 : undefined}
          >
            <div className="hf-mcp-panel-inner">
              <div className="hf-mcp-card">
                <div className="hf-mcp-code-head">
                  <div>
                    <h2 className="hf-mcp-h2">Raio-X Ao Vivo (Chamadas MCP)</h2>
                    <p className="hf-mcp-muted">
                      Atualiza a cada 3s. Mostra chamadas feitas tanto pelo Simulador quanto por
                      clientes reais (Claude Desktop / Cursor / Antigravity) conectados ao{" "}
                      <code>agents-swarm-mcp</code>.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="hf-chip"
                    onClick={() => void fetchTraces()}
                  >
                    Atualizar Agora
                  </button>
                </div>

                {traces.length === 0 ? (
                  <div className="hf-mcp-empty">
                    Nenhuma chamada MCP registrada ainda nesta sessão. Teste uma tool no{" "}
                    <strong>Simulador LLM</strong> ou conecte sua IDE na aba{" "}
                    <strong>Conectar &amp; Segurança</strong>.
                  </div>
                ) : (
                  <div className="hf-mcp-table-wrap">
                    <table className="hf-mcp-table">
                      <caption>Histórico recente de invocações MCP</caption>
                      <thead>
                        <tr>
                          <th scope="col">Origem</th>
                          <th scope="col">Tipo / Nome</th>
                          <th scope="col">Rota HTTP</th>
                          <th scope="col">Status</th>
                          <th scope="col">Latência</th>
                          <th scope="col">Payload</th>
                        </tr>
                      </thead>
                      <tbody>
                        {traces.map((tr) => (
                          <tr key={tr.id}>
                            <td>
                              <span
                                className={`hf-mcp-badge ${
                                  tr.source === "external_mcp_client"
                                    ? "is-read"
                                    : "is-resource"
                                }`}
                              >
                                {tr.source === "external_mcp_client"
                                  ? "IDE/LLM Real"
                                  : "Simulador"}
                              </span>
                            </td>
                            <td>
                              <code>{tr.name}</code>
                            </td>
                            <td>
                              <code>
                                {tr.method} {tr.path}
                              </code>
                            </td>
                            <td>{tr.status_code}</td>
                            <td>{tr.latency_ms} ms</td>
                            <td>
                              {tr.response_bytes != null
                                ? `${tr.response_bytes} B`
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* TAB 5: CONECTAR & SEGURANÇA */}
          <div
            role="tabpanel"
            id={`${baseId}-panel-setup`}
            aria-labelledby={`${baseId}-tab-setup`}
            hidden={activeTab !== "setup"}
            tabIndex={activeTab === "setup" ? 0 : undefined}
          >
            <div className="hf-mcp-panel-inner">
              <div className="hf-mcp-card">
                <div className="hf-mcp-code-head">
                  <div>
                    <h2 className="hf-mcp-h2">
                      Configuração Plug-and-Play (<code>mcp_config.json</code>)
                    </h2>
                    <p className="hf-mcp-muted">
                      Cole este JSON na configuração MCP do Claude Desktop, Cursor ou Antigravity.
                    </p>
                  </div>
                  <CopyTextButton
                    text={generatedConfigJson}
                    label="Copiar JSON"
                    ariaLabel="Copiar configuração JSON do servidor MCP"
                  />
                </div>

                <div className="hf-mcp-filter-row">
                  <button
                    type="button"
                    className={`hf-chip ${configMode === "uv" ? "is-active" : ""}`}
                    aria-pressed={configMode === "uv"}
                    onClick={() => setConfigMode("uv")}
                  >
                    Via uv (Recomendado)
                  </button>
                  <button
                    type="button"
                    className={`hf-chip ${configMode === "venv" ? "is-active" : ""}`}
                    aria-pressed={configMode === "venv"}
                    onClick={() => setConfigMode("venv")}
                  >
                    Binário .venv direto
                  </button>
                  <button
                    type="button"
                    className={`hf-chip ${targetEnvPort === "8090" ? "is-active" : ""}`}
                    aria-pressed={targetEnvPort === "8090"}
                    onClick={() => setTargetEnvPort("8090")}
                  >
                    Stable (:8090)
                  </button>
                  <button
                    type="button"
                    className={`hf-chip ${targetEnvPort === "8091" ? "is-active" : ""}`}
                    aria-pressed={targetEnvPort === "8091"}
                    onClick={() => setTargetEnvPort("8091")}
                  >
                    Playground (:8091)
                  </button>
                </div>

                <pre className="hf-mcp-pre">
                  <code>{generatedConfigJson}</code>
                </pre>
              </div>

              <div className="hf-mcp-grid-2">
                <div className="hf-mcp-card">
                  <h2 className="hf-mcp-h2">Guardrails Ativos no MCP Local</h2>
                  <ul className="hf-mcp-list">
                    <li>
                      <strong>Segredos mascarados:</strong> nenhuma tool lê <code>.env</code> e
                      campos de API key passam por dupla redação.
                    </li>
                    <li>
                      <strong>Anti-Prompt Injection:</strong> respostas de bots/alvos externos são
                      encapsuladas em <code>untrusted_external_data</code>.
                    </li>
                    <li>
                      <strong>Controle limitado:</strong> <code>start_campaign</code> restringe{" "}
                      <code>max_waves</code> (1–60) e <code>interval_seconds</code> (5–300s).
                    </li>
                    <li>
                      <strong>Logs isolados:</strong> apenas <code>stderr</code>; <code>stdout</code>{" "}
                      fica reservado ao JSON-RPC.
                    </li>
                  </ul>
                </div>

                <div className="hf-mcp-card">
                  <h2 className="hf-mcp-h2">Rotas Bloqueadas Propositalmente</h2>
                  <div className="hf-mcp-blocked-list">
                    {catalog?.blocked_routes.map((blk) => (
                      <div key={blk.route} className="hf-mcp-blocked-item">
                        <div className="hf-mcp-item-top">
                          <code>
                            {blk.method} {blk.route}
                          </code>
                          <span className="hf-mcp-badge is-blocked">
                            BLOQUEADA · {blk.risk_level}
                          </span>
                        </div>
                        <p className="hf-mcp-blocked-reason">{blk.reason_pt}</p>
                      </div>
                    ))}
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
