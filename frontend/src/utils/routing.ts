export type HiveSubTabId = "queen" | "swarm" | "incubator";
export type SettingsTabId = "onboarding" | "ai_models" | "channels" | "swarm" | "general";
export type McpLabTabId = "workbench" | "setup";

export type ActiveRoute =
  | { macro: "hive"; sub: HiveSubTabId }
  | { macro: "gardens"; sub: "new" | string }
  | { macro: "mcp"; sub: McpLabTabId }
  | { macro: "settings"; sub: SettingsTabId }
  | { macro: "not_found"; path: string };

export type FooterModalId = "terms" | "privacy" | "documentation";

const SETTINGS_TABS = new Set<SettingsTabId>([
  "onboarding",
  "ai_models",
  "channels",
  "swarm",
  "general",
]);

const MCP_TABS = new Set<McpLabTabId>(["workbench", "setup"]);

export function parseRouteFromLocation(
  loc: Pick<Location, "pathname" | "search" | "hash">
): ActiveRoute {
  const cleanPath = loc.pathname.replace(/\/+$/, "") || "/";

  if (cleanPath === "/" || cleanPath.startsWith("/hive")) {
    const params = new URLSearchParams(loc.search);
    const viewParam = params.get("view");
    const hash = loc.hash.replace(/^#\/?/, "").toLowerCase();

    if (viewParam === "settings" || hash === "settings") {
      return { macro: "settings", sub: "onboarding" };
    }
    return { macro: "gardens", sub: "sandbox" };
  }

  const segments = cleanPath.split("/").filter(Boolean);

  if (segments[0] === "gardens") {
    if (segments.length === 1) {
      return { macro: "gardens", sub: "sandbox" };
    }
    if (segments.length === 2 && segments[1].trim().length > 0) {
      let decoded = segments[1];
      try {
        decoded = decodeURIComponent(segments[1]);
      } catch {
        decoded = segments[1];
      }
      return { macro: "gardens", sub: decoded };
    }
    return { macro: "not_found", path: loc.pathname };
  }

  if (segments[0] === "mcp") {
    if (segments.length === 1) {
      return { macro: "mcp", sub: "workbench" };
    }
    if (segments.length === 2) {
      if (MCP_TABS.has(segments[1] as McpLabTabId)) {
        return { macro: "mcp", sub: segments[1] as McpLabTabId };
      }
      if (["overview", "catalog", "simulator", "traces"].includes(segments[1])) {
        return { macro: "mcp", sub: "workbench" };
      }
    }
    return { macro: "not_found", path: loc.pathname };
  }

  if (segments[0] === "settings") {
    if (segments.length === 1) {
      return { macro: "settings", sub: "onboarding" };
    }
    if (segments.length === 2 && SETTINGS_TABS.has(segments[1] as SettingsTabId)) {
      return { macro: "settings", sub: segments[1] as SettingsTabId };
    }
    return { macro: "not_found", path: loc.pathname };
  }

  return { macro: "not_found", path: loc.pathname };
}

export function routeToPath(route: ActiveRoute): string {
  switch (route.macro) {
    case "hive":
      return "/gardens/sandbox";
    case "gardens":
      return `/gardens/${encodeURIComponent(route.sub)}`;
    case "mcp":
      return `/mcp/${route.sub}`;
    case "settings":
      return `/settings/${route.sub}`;
    case "not_found":
      return route.path || "/not-found";
  }
}

export function getPreservedSearch(search: string): string {
  if (!search) {
    return "";
  }
  const params = new URLSearchParams(search);
  params.delete("view");
  params.delete("preview");
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

const SETTINGS_TITLES: Record<SettingsTabId, string> = {
  onboarding: "Settings: Onboarding — Agents Swarm Alpha",
  ai_models: "Settings: AI & Models — Agents Swarm Alpha",
  channels: "Settings: Channels — Agents Swarm Alpha",
  swarm: "Settings: Swarm & Pacing — Agents Swarm Alpha",
  general: "Settings: General — Agents Swarm Alpha",
};

const MCP_TITLES: Record<McpLabTabId, string> = {
  workbench: "MCP Lab: Workbench — Agents Swarm",
  setup: "MCP Lab: Conectar & Segurança — Agents Swarm",
};

export function getRouteTitle(route: ActiveRoute, gardenName?: string): string {
  switch (route.macro) {
    case "hive":
      return `Garden: ${gardenName || "Sandbox"} — Agents Swarm Alpha`;
    case "gardens":
      if (route.sub === "new") {
        return "New Garden — Agents Swarm Alpha";
      }
      return `Garden: ${gardenName || route.sub} — Agents Swarm Alpha`;
    case "mcp":
      return MCP_TITLES[route.sub];
    case "settings":
      return SETTINGS_TITLES[route.sub];
    case "not_found":
      return "Page Not Found — Agents Swarm Alpha";
  }
}
