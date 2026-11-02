# Production Readiness: History API Routing, FastAPI Static Serving, Institutional Footer, and UI Resilience

*   **Author:** Hugo S. Nascimento (`@hugosnascimento`) & Ednaldo B. Souza Jr. (`@ebsj`) — hsnlabs
*   **Status:** Draft
*   **Date:** 2026-11-01

--------------------------------------------------------------------------------

## Overview

Agents Swarm provides a biomimetic multi-agent workspace (`HiveWorkspace`) for orchestrating WhatsApp and web conversational surface evaluations. Currently, all screen transitions (`Hive`, `Gardens`, `Settings`, and the `Spatial Canvas Preview`) occur only inside in-memory React state (`useState`) without updating the browser URL path or `document.title`. Additionally, the application lacks an institutional footer with legal and operational documentation dialogs, a top-level React error boundary against uncaught rendering exceptions, consistent `Escape` key modal dismissal, Open Graph link metadata, and single-service SPA static file serving in FastAPI.

This design specifies the changes required to make the Agents Swarm web interface behave as a production-ready Single Page Application (SPA) under both the Vite development server (`:5173`) and the FastAPI backend server (`:8090`, Model A).

## The Problem

When operating or demonstrating Agents Swarm outside a throwaway development session, five concrete deficiencies degrade usability and reliability:

1.  **Loss of Navigation Context on Browser Refresh or Back/Forward Navigation:**
    Because `HiveWorkspace.tsx` stores `route` (`ActiveRoute`) exclusively in React memory after initial mount, pressing `F5` / `Cmd+R` while inspecting a garden (`/gardens/sandbox`) or configuring an integration (`/settings/channels`) resets the UI back to `Hive > Queen`. Pressing the browser Back button (or executing a two-finger trackpad swipe on macOS) navigates away from the application entirely instead of returning to the previously visited tab.
2.  **Inability to Serve Frontend Routes from FastAPI (Model A Deployment Gap):**
    `agents_swarm/server/app.py` currently exposes only `/api/*` and `/ws/hive`. Running the compiled frontend (`frontend/dist`) requires a separate HTTP server, and direct requests to client paths such as `GET /hive/queen` against FastAPI return `404 Not Found`. Conversely, a naive catch-all route in FastAPI would accidentally return `200 OK` (`index.html`) for mistyped `/api/*` endpoints instead of `404 application/json`.
3.  **Absence of Institutional Governance & Documentation Surface:**
    The workspace ends directly after the active stage cards without a footer identifying the platform, copyright, Terms of Use, Privacy Policy, or operator Documentation.
4.  **Unhandled Render Exceptions & Modal Keyboard Conflicts:**
    The React root (`main.tsx` / `App.tsx`) has no `ErrorBoundary`; any unexpected payload shape during rendering unmounts the entire application into a blank white screen. Furthermore, `HiveSettingsView.tsx` binds a global `window` `Escape` listener that exits the Settings screen even if an overlay modal is open on top of it, while `OnboardingModal.tsx` and `ScoutProfileModal.tsx` lack unified `Escape` dismissal.
5.  **Missing Social & Link Preview Metadata:**
    `frontend/index.html` lacks `<meta name="description">`, Open Graph (`og:*`), and Twitter Card (`twitter:*`) tags, resulting in bare URLs when links are shared in chat channels.

**The Proposed Solution:** Implement a zero-dependency History API router (`frontend/src/utils/routing.ts`) synchronized bidirectionally with `App.tsx`, `HiveWorkspace.tsx`, and `HiveSettingsView.tsx` (supporting `/hive/queen`, `/hive/swarm`, `/hive/incubator`, `/gardens/new`, `/gardens/<id>`, `/settings/<tab>`, `/preview/spatial`, dynamic `document.title`, and an in-shell 404 view); add a guarded SPA static file handler in `agents_swarm/server/app.py`; add an institutional footer with accessible modal dialogs (`Terms of Use`, `Privacy Policy`, `Documentation`); wrap the app in a class-based `ErrorBoundary`; standardize `Escape` key precedence across all modals; and add Open Graph metadata to `frontend/index.html`.

## Goals

*   **Bidirectional History API URL Routing:** Synchronize all primary menu and sub-tab transitions with the browser URL via `window.history.pushState`, `window.history.replaceState`, and `popstate` listeners across `/hive/queen`, `/hive/swarm`, `/hive/incubator`, `/gardens/new`, `/gardens/<id>`, `/settings/<tab>` (`onboarding`, `ai_models`, `channels`, `swarm`, `general`), and `/preview/spatial`, while maintaining backward compatibility for root `/` entry with legacy query/hash parameters (`?view=`, `?preview=spatial`, `#settings`, `#gardens`, `#sandbox`, `#langgraph`).
*   **Dynamic Browser Tab Titles & In-Shell 404 State:** Update `document.title` deterministically on every route change and render an in-shell 404 fallback card (`{ macro: "not_found", path: string }`) with a one-click recovery button to `/hive/queen` whenever an unrecognized URL path is requested.
*   **Model A SPA Static Serving in FastAPI:** Serve compiled assets from `frontend/dist` and return `frontend/dist/index.html` for client SPA routes in `agents_swarm/server/app.py` when `frontend/dist/index.html` exists, while strictly preserving `404 application/json` responses for unknown `/api/*` and `/ws/*` paths and blocking directory traversal (`..`).
*   **Institutional Footer with Governance Modals:** Render a footer at the bottom of the workspace stage displaying copyright notice and buttons for **Terms of Use**, **Privacy Policy**, and **Documentation** that open accessible modal dialogs.
*   **Global Error Boundary, Modal `Escape` Precedence & Open Graph Metadata:** Wrap the React root in `ErrorBoundary.tsx` with recovery actions, ensure pressing `Escape` dismisses only the topmost active modal without closing underlying views such as `HiveSettingsView`, and populate `frontend/index.html` with description, Open Graph, and Twitter Card meta tags.

## Non-Goals

*   **User Authentication or API Token Gates:** The application operates in a local environment; login screens, session cookies, and backend bearer token middlewares are excluded.
*   **Modal State Serialization in URL Query Parameters:** Opening transient modals (`ScoutProfileModal`, `OnboardingModal`, or footer legal modals) will not mutate the URL query string (e.g., `?scout=bee-scout-001` is out of scope).
*   **Real-Time Telemetry Bar in Footer:** The institutional footer will contain only static institutional identity and modal triggers, excluding live WebSocket ping or API health counters.
*   **Toast Notification System or WebSocket Auto-Reconnect:** Changes to `useHiveSocket.ts` reconnection timers or global toast notification queues are out of scope for this design.

## Open Questions

*   None. All scope boundaries, URL path conventions, and deployment model choices (Model A) were resolved during the brainstorming phase.

## Critical User Journeys (CUJs)

### CUJ 1: Deep Linking, Tab Navigation, and Browser History (`Back` / `Forward` / `Refresh`)

*   **Given**: The operator opens the application at `/` (which normalizes via `replaceState` to `/hive/queen` with `document.title` set to `"Queen's Chamber — Agents Swarm"`).
*   **When**: The operator clicks `Gardens -> Sandbox` (URL updates to `/gardens/sandbox`, title updates to `"Sandbox — Gardens — Agents Swarm"`), then clicks `Settings` and selects the `AI Models` tab (URL updates to `/settings/ai_models`, title updates to `"AI Models — Settings — Agents Swarm"`), presses the browser `Refresh` (`F5`) button, and then presses the browser `Back` button.
*   **Then**: After `Refresh`, the application remains on `/settings/ai_models` with the `AI Models` tab active. After pressing `Back`, `popstate` fires and returns the operator to `/gardens/sandbox` without reloading the page.

### CUJ 2: Unknown URL Path (404 Fallback) and FastAPI Model A Serving

*   **Given**: `frontend/dist` has been built (`npm --prefix frontend run build`) and FastAPI (`agents_swarm/server/app.py`) is running on port `8090`.
*   **When**: (1) A browser requests `GET /hive/nonexistent-chamber`, and (2) an API client requests `GET /api/nonexistent-endpoint`.
*   **Then**: For (1), FastAPI serves `frontend/dist/index.html` with HTTP `200 OK`, React mounts `HiveWorkspace` in `{ macro: "not_found", path: "/hive/nonexistent-chamber" }`, sets `document.title` to `"Page Not Found — Agents Swarm"`, and displays the in-shell 404 card with a `"Return to Queen's Chamber"` button that navigates to `/hive/queen`. For (2), FastAPI returns HTTP `404 Not Found` with JSON payload `{"detail": "Not Found"}`.

### CUJ 3: Institutional Footer Modals and `Escape` Key Precedence

*   **Given**: The operator is on `/settings/general` inside `HiveSettingsView`.
*   **When**: The operator scrolls to the institutional footer, clicks `Terms of Use` (opening the Terms of Use modal dialog), and presses the `Escape` key once.
*   **Then**: The `Terms of Use` modal closes while the operator remains on `/settings/general` inside `HiveSettingsView` (the underlying Settings view is not closed by the modal's `Escape` event). Pressing `Escape` a second time when no modal is open exits `HiveSettingsView` back to the previous workspace route.

### CUJ 4: Uncaught Component Error Recovery via Global `ErrorBoundary`

*   **Given**: The operator is interacting with the application wrapped by `ErrorBoundary`.
*   **When**: A child component throws an uncaught synchronous render error.
*   **Then**: `ErrorBoundary` catches the error, prevents a blank white screen, logs the error via `componentDidCatch`, and renders a styled fallback card offering `"Return to Queen's Chamber"` (which resets the error state and navigates to `/hive/queen`) and `"Reload Application"`.

## Technical Plan (Architecture)

### 1. System Topology & Routing Data Flow

The routing and production-shell architecture spans two layers:
1. **Client-Side History Router (`frontend/src/utils/routing.ts`, `App.tsx`, `HiveWorkspace.tsx`, `HiveSettingsView.tsx`)**: A pure TypeScript URL parser and serializer that maps `window.location` (`pathname`, `search`, `hash`) to the application state and pushes state transitions back to the browser History API.
2. **Server-Side Model A Static & SPA Responder (`agents_swarm/server/app.py`)**: A FastAPI catch-all GET handler registered after all `/api/*` and `/ws/*` routes that serves compiled static files from `frontend/dist` and falls back to `frontend/dist/index.html` for client routes.

```text
+========================================================================================+
|                           BROWSER (History API & DOM Shell)                            |
|                                                                                        |
|   window.location (/hive/queen, /gardens/:id, /settings/:tab, /preview/spatial)        |
|          |                                                       ^                     |
|          | initial mount & popstate                              | pushState /         |
|          v                                                       | replaceState        |
|   +--------------------------------------------------------------+-----------------+   |
|   |                   frontend/src/utils/routing.ts                                |   |
|   |  parseRouteFromLocation() | routeToPath() | getRouteTitle() | isSpatialPreview |   |
|   +--------------+-----------------------------------------------+-----------------+   |
|                  |                                               ^                     |
|                  v                                               |                     |
|   +--------------------------------------------------------------------------------+   |
|   |              ErrorBoundary (frontend/src/components/ErrorBoundary.tsx)         |   |
|   |  +--------------------------------------------------------------------------+  |   |
|   |  |                          App.tsx                                         |  |   |
|   |  |  - If /preview/spatial -> <SpatialCanvasPreview />                       |  |   |
|   |  |  - Otherwise           -> <HiveWorkspace />                              |  |   |
|   |  |      +-- Active Stage: Queen | Swarm | Incubator | Gardens | Settings    |  |   |
|   |  |      +-- 404 Stage:    In-shell NotFound Card (when macro="not_found")   |  |   |
|   |  |      +-- Footer:       <footer class="hf-footer"> (Terms | Privacy | Docs)|  |   |
|   |  +--------------------------------------------------------------------------+  |   |
|   +--------------------------------------------------------------------------------+   |
+==========================================|=============================================+
                                           | HTTP GET / WS
                                           v
+========================================================================================+
|                     FASTAPI BACKEND (agents_swarm/server/app.py)                       |
|                                                                                        |
|  1. /api/* routes       --> FastAPI REST handlers (unknown /api/* -> 404 JSON)         |
|  2. /ws/hive            --> FastAPI WebSocket handler                                  |
|  3. /{full_path:path}   --> Model A Static & SPA Handler:                              |
|       - Rejects "api/*" and "ws/*" with HTTPException(404, detail="Not Found")         |
|       - If file exists in frontend/dist (and is_relative_to dist) -> FileResponse      |
|       - Otherwise if frontend/dist/index.html exists -> FileResponse(index.html)       |
+========================================================================================+
```

### 2. URL Taxonomy, Route Contracts & Title Resolution

All URL parsing and formatting logic is centralized in `frontend/src/utils/routing.ts` and shared by `App.tsx` and `HiveWorkspace.tsx`:

```ts
export type HiveSubTabId = "queen" | "swarm" | "incubator";

export type SettingsTabId =
  | "onboarding"
  | "ai_models"
  | "channels"
  | "swarm"
  | "general";

export type ActiveRoute =
  | { macro: "hive"; sub: HiveSubTabId }
  | { macro: "gardens"; sub: "new" | string }
  | { macro: "settings"; sub: SettingsTabId }
  | { macro: "not_found"; path: string };

export type FooterModalId = "terms" | "privacy" | "documentation";
```

| Browser Path (`pathname`) | Legacy Root (`/`) Alias Supported | Parsed State (`ActiveRoute` or Preview) | `document.title` Value |
| :--- | :--- | :--- | :--- |
| `/hive/queen` | `/`, `/hive` | `{ macro: "hive", sub: "queen" }` | `"Queen's Chamber — Agents Swarm"` |
| `/hive/swarm` | — | `{ macro: "hive", sub: "swarm" }` | `"Swarm — Agents Swarm"` |
| `/hive/incubator` | — | `{ macro: "hive", sub: "incubator" }` | `"Incubator — Agents Swarm"` |
| `/gardens/new` | — | `{ macro: "gardens", sub: "new" }` | `"New Garden — Gardens — Agents Swarm"` |
| `/gardens/:id` | `/?view=sandbox`, `/?view=langgraph`, `/#gardens`, `/#sandbox`, `/#langgraph` (maps to `id = "sandbox"`) | `{ macro: "gardens", sub: decodeURIComponent(id) }` | `"<Garden Name or ID> — Gardens — Agents Swarm"` |
| `/settings/onboarding` | `/settings`, `/?view=settings`, `/#settings` | `{ macro: "settings", sub: "onboarding" }` | `"Onboarding — Settings — Agents Swarm"` |
| `/settings/ai_models` | — | `{ macro: "settings", sub: "ai_models" }` | `"AI Models — Settings — Agents Swarm"` |
| `/settings/channels` | — | `{ macro: "settings", sub: "channels" }` | `"Channels — Settings — Agents Swarm"` |
| `/settings/swarm` | — | `{ macro: "settings", sub: "swarm" }` | `"Swarm Sizing — Settings — Agents Swarm"` |
| `/settings/general` | — | `{ macro: "settings", sub: "general" }` | `"General — Settings — Agents Swarm"` |
| `/preview/spatial` | `/?preview=spatial` | `isSpatialPreview = true` in `App.tsx` | `"Spatial Preview — Agents Swarm"` |
| Any other path (e.g. `/unknown`, `/hive/foo`, `/settings/foo`, `/gardens/a/b`) | — | `{ macro: "not_found", path: pathname }` | `"Page Not Found — Agents Swarm"` |

#### URL Normalization & Navigation Mechanics

1. **Initial Mount Normalization**:
   - When `HiveWorkspace` mounts on `/` (or `/hive`, `/settings`, or with legacy `?view=` / `#` markers) and the resolved `route.macro !== "not_found"`, it calls `window.history.replaceState(null, "", targetPath + preservedSearch)` where `preservedSearch` strips only consumed legacy `view` parameters while keeping functional query parameters such as `?wave=2`.
2. **Programmatic Navigation (`navigate`)**:
   - Updating the existing `navigate(next: ActiveRoute, options?: { replace?: boolean })` helper in `HiveWorkspace.tsx` (`lines 701-715`):
     - If `next.macro === "hive" || next.macro === "gardens"`, stores `next` in `lastWorkspaceRoute` so closing Settings returns to the prior workspace screen (excluding `{ macro: "not_found" }`).
     - Calls `setRoute(next)` inside `document.startViewTransition` when available.
     - Computes `nextPath = routeToPath(next)`. If `window.location.pathname !== nextPath`, calls `window.history.pushState(null, "", nextPath)` (or `replaceState` when `options?.replace` is true).
3. **Browser Back/Forward (`popstate`) Synchronization**:
   - Both `App.tsx` (for `/preview/spatial`) and `HiveWorkspace.tsx` (for `ActiveRoute`) attach a `window` `popstate` listener that re-evaluates `window.location` and updates state without pushing a duplicate history entry.

### 3. Bidirectional Settings Sub-Tab Synchronization

In `frontend/src/components/HiveSettingsView.tsx`:
1. Extend `HiveSettingsViewProps` with:
   - `onTabChange?: (tab: SettingsTabId) => void`
   - `disableEscapeClose?: boolean`
2. Add a `useEffect` synchronizing `activeTab` whenever `initialTab` changes (`useEffect(() => { setActiveTab(initialTab); }, [initialTab])`) so browser Back/Forward navigation between `/settings/onboarding` and `/settings/channels` updates the rendered pane.
3. Update the category rail button click handler to invoke both `setActiveTab(item.id)` and `onTabChange?.(item.id)`. In `HiveWorkspace.tsx`, pass `onTabChange={(tab) => navigate({ macro: "settings", sub: tab })}`.

### 4. Modal `Escape` Key Precedence & Institutional Footer

To prevent `Escape` key collisions when a modal is open on top of `HiveSettingsView`:
1. **Escape Precedence Rule**:
   - `HiveWorkspace.tsx` tracks `activeFooterModal: FooterModalId | null` and `profileModalBee: PixelBeeActor | null` (`line 1268`).
   - When `activeFooterModal !== null` or `profileModalBee !== null`, `HiveWorkspace` passes `disableEscapeClose={true}` to `HiveSettingsView`.
   - Inside `HiveSettingsView.tsx`, the `Escape` key listener checks `if (disableEscapeClose || e.defaultPrevented) return;` before calling `onClose()`.
   - `ScoutProfileModal.tsx`, `OnboardingModal.tsx`, and the Institutional Footer modal in `HiveWorkspace.tsx` each bind an `Escape` listener on capture phase (`true`) while open that calls `e.preventDefault()`, `e.stopPropagation()`, and invokes their respective `onClose` callback.
2. **Institutional Footer & Governance Modals**:
   - Rendered at the bottom of `<main className="hf-stage">` (`line 1596`) in `HiveWorkspace.tsx` via `<footer className="hf-footer" role="contentinfo">`.
   - Left column: `© 2026 Agents Swarm · Biomimetic Multi-Agent Observability`.
   - Right column: Three `<button type="button" className="hf-footer-link">` elements: `Terms of Use`, `Privacy Policy`, and `Documentation`.
   - Clicking any button sets `activeFooterModal` to `"terms"`, `"privacy"`, or `"documentation"`, rendering an accessible modal dialog (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="hf-legal-modal-title"`) populated from `FOOTER_MODAL_CONTENT`.

### 5. Global React `ErrorBoundary`

`frontend/src/components/ErrorBoundary.tsx` defines a React class component wrapping `<App />` in `frontend/src/main.tsx`:
- State: `{ hasError: boolean; errorMessage: string | null }`.
- `static getDerivedStateFromError(error: unknown)` sets `hasError: true` and extracts the error message.
- `componentDidCatch(error: Error, info: React.ErrorInfo)` logs the diagnostic stack to `console.error`.
- When `hasError` is true, renders a parchment-styled card (`role="alert"`) with the error summary and two recovery buttons:
  1. `"Return to Queen's Chamber"`: calls `window.history.pushState(null, "", "/hive/queen")`, resets `{ hasError: false, errorMessage: null }`, and dispatches `new PopStateEvent("popstate")`.
  2. `"Reload Application"`: calls `window.location.assign("/hive/queen")`.

### 6. FastAPI Model A Static & SPA Catch-All (`agents_swarm/server/app.py`)

In `agents_swarm/server/app.py`:
1. Update `create_app` signature (`lines 265-271`) to preserve all five existing optional parameters (`ledger`, `queen`, `scheduler`, `inspector`, `settings`) and append `frontend_dist_dir: Path | None = None` as the sixth parameter (defaulting to `Path(__file__).resolve().parents[2] / "frontend" / "dist"`).
2. At the end of `create_app()` (after all `/api/*` and `/ws/hive` routes are registered), register `@app.get("/{full_path:path}", include_in_schema=False)`:
   - **Step 1 (API & WS Protection)**: Normalize `cleaned = full_path.strip("/")`. If `cleaned == "api" or cleaned.startswith("api/") or cleaned == "ws" or cleaned.startswith("ws/")`, raise `HTTPException(status_code=404, detail="Not Found")`.
   - **Step 2 (Build Directory Check)**: Resolve `dist_root = (frontend_dist_dir or default_dist_dir).resolve()` and `index_file = dist_root / "index.html"`. If `not index_file.is_file()`, raise `HTTPException(status_code=404, detail="Not Found")`.
   - **Step 3 (Static Asset Serving with Path Traversal Guard)**: If `cleaned` is non-empty, compute `candidate = (dist_root / cleaned).resolve()`. If `candidate.is_relative_to(dist_root)` and `candidate.is_file()`, return `FileResponse(candidate)`.
   - **Step 4 (SPA Entry Fallback)**: Return `FileResponse(index_file)` with HTTP `200 OK`.

## Alternatives Considered

### Alternative A: Third-Party Routing Library (`react-router-dom`)

*   **Pros**: Provides declarative `<Routes>` and `<Route>` components and built-in hooks (`useNavigate`, `useParams`).
*   **Cons**: Adds an external runtime dependency (`react-router-dom` / `@remix-run/router`) to a frontend that currently depends only on `react` and `react-dom`; requires wrapping `<HiveWorkspace />` and `<App />` in `<BrowserRouter>` or `<MemoryRouter>` across component tests; duplicates the existing `ActiveRoute` discriminated union state machine in `HiveWorkspace.tsx`.
*   **Reason for Rejection**: Rejected because a 70-line pure TypeScript History API module (`frontend/src/utils/routing.ts`) maps 1-to-1 with `ActiveRoute` with zero external dependencies and zero test-wrapper friction.

### Alternative B: URL Hash Routing (`#/hive/queen`, `#/gardens/sandbox`)

*   **Pros**: Requires no server-side SPA fallback route because the browser never sends the `#` fragment to the HTTP server on refresh.
*   **Cons**: Produces non-standard `#` URLs in the address bar; conflicts with existing hash anchor handling and mixes fragment identifiers with path semantics.
*   **Reason for Rejection**: Rejected in favor of standard History API paths (`/hive/queen`, `/gardens/sandbox`, `/settings/onboarding`) paired with Model A SPA fallback in FastAPI and native Vite fallback in development.

### Alternative C: Model B Deployment (Frontend Served Exclusively by Separate Node/Vite Server)

*   **Pros**: Requires zero changes to `agents_swarm/server/app.py`.
*   **Cons**: Requires keeping two separate servers (Node/Vite on `:5173` and FastAPI/Uvicorn on `:8090`) running in every deployment scenario; visiting the FastAPI port (`:8090`) directly in a browser returns HTTP `404 Not Found`.
*   **Reason for Rejection**: Rejected in favor of Model A, which preserves the Vite development proxy workflow on `:5173` while allowing FastAPI on `:8090` to serve `frontend/dist` and SPA routes directly as a single self-contained service once built.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Path Traversal Prevention**: The FastAPI static asset resolver in `agents_swarm/server/app.py` must canonicalize requested paths via `Path.resolve()` and verify `candidate.is_relative_to(dist_root)` before returning a `FileResponse`, preventing any `..` traversal outside `frontend/dist`.
*   **API Contract Preservation**: Unknown paths under `/api/*` or `/ws/*` must never fall back to `frontend/dist/index.html`; they must continue returning HTTP `404` with `application/json` body `{"detail": "Not Found"}`.
*   **Performance & Bundle Footprint**: Client-side routing, `ErrorBoundary`, and the institutional footer are implemented using native browser APIs and React 19 primitives, adding zero third-party npm packages to `frontend/package.json`.
*   **Accessibility (a11y)**: Institutional footer modals (`Terms of Use`, `Privacy Policy`, `Documentation`), `ScoutProfileModal`, and `OnboardingModal` must expose `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`, and support deterministic dismissal via the `Escape` key.
*   **Rollout & Backward Compatibility**: When `frontend/dist/index.html` is absent (such as in backend-only CI runs where the frontend was not compiled), `create_app()` must initialize normally without raising startup errors. Legacy root query/hash URLs (`/?view=settings`, `/?view=sandbox`, `/?preview=spatial`, `/#settings`, `/#gardens`) remain supported and normalize to their canonical History API paths on mount.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

The implementation is organized into three incremental phases so each layer (frontend routing & shell resilience, modal precedence & institutional footer, and backend Model A static serving) can be verified independently.

### Phase 1: Pure Routing Utilities, Global ErrorBoundary & HTML Metadata

#### 1. `./frontend/index.html` [Modify]
*   **Rationale**: Adds baseline document description, Open Graph (`og:*`), and Twitter Card (`twitter:*`) metadata so shared links and bookmarks render informative previews, and updates the default `<title>` to match the application brand.
*   **Changes**:
    *   Update `<title>` (`line 11`) from `"Agents Swarm — Spatial Hive Workspace"` to `"Agents Swarm — Biomimetic Multi-Agent Observability"`.
    *   Insert `<meta name="description" content="Biomimetic multi-agent observability, conversational garden sandboxes, and WhatsApp swarm orchestration." />`.
    *   Insert `<meta property="og:title" content="Agents Swarm — Biomimetic Multi-Agent Observability" />`, `<meta property="og:description" content="Real-time Queen's Chamber, Scout Incubator, and conversational evaluation gardens." />`, `<meta property="og:type" content="website" />`, and `<meta property="og:image" content="/brand/favicons/apple-touch-icon.png" />`.
    *   Insert `<meta name="twitter:card" content="summary" />`, `<meta name="twitter:title" content="Agents Swarm — Biomimetic Multi-Agent Observability" />`, and `<meta name="twitter:description" content="Biomimetic multi-agent observability and conversational garden sandboxes." />`.

#### 2. `./frontend/src/utils/routing.ts` [Create]
*   **Rationale**: Centralizes bidirectional History API URL parsing, canonical path serialization, legacy query/hash migration, and dynamic tab title computation in a pure module with zero external dependencies.
*   **Exported Types & Signatures**:
    *   `export type HiveSubTabId = "queen" | "swarm" | "incubator";`
    *   `export type SettingsTabId = "onboarding" | "ai_models" | "channels" | "swarm" | "general";`
    *   `export type ActiveRoute = | { macro: "hive"; sub: HiveSubTabId } | { macro: "gardens"; sub: "new" | string } | { macro: "settings"; sub: SettingsTabId } | { macro: "not_found"; path: string };`
    *   `export type FooterModalId = "terms" | "privacy" | "documentation";`
    *   `export function isSpatialPreviewLocation(loc: Pick<Location, "pathname" | "search">): boolean` — Returns `true` when `loc.pathname === "/preview/spatial"` or `new URLSearchParams(loc.search).get("preview") === "spatial"`.
    *   `export function parseRouteFromLocation(loc: Pick<Location, "pathname" | "search" | "hash">): ActiveRoute` — Normalizes `pathname` (stripping trailing slashes except root `/`), resolves legacy query/hash aliases when `pathname === "/"` (`?view=settings` or `#settings` -> `{ macro: "settings", sub: "onboarding" }`; `?view=sandbox`, `?view=langgraph`, `#gardens`, `#sandbox`, `#langgraph` -> `{ macro: "gardens", sub: "sandbox" }`), matches `/hive/:sub`, `/gardens/:id`, `/settings/:tab`, and returns `{ macro: "not_found", path: loc.pathname }` for any unrecognized path.
    *   `export function routeToPath(route: ActiveRoute): string` — Maps `{ macro: "hive", sub }` to `` `/hive/${sub}` ``, `{ macro: "gardens", sub }` to `` `/gardens/${encodeURIComponent(sub)}` ``, `{ macro: "settings", sub }` to `` `/settings/${sub}` ``, and `{ macro: "not_found", path }` to `path`.
    *   `export function getPreservedSearch(search: string): string` — Strips consumed legacy parameters (`view`, `preview`) from `URLSearchParams` while preserving operational parameters such as `wave`, returning either `""` or `` `?${params.toString()}` ``.
    *   `export function getRouteTitle(route: ActiveRoute, gardenName?: string): string` — Returns the human-readable `document.title` string defined in the Route Contract & URL Mapping Table.

#### 3. `./frontend/src/components/ErrorBoundary.tsx` [Create]
*   **Rationale**: Prevents uncaught React render or lifecycle exceptions from leaving the operator on a blank screen, providing an in-theme recovery card.
*   **Exported Class & Contract**:
    *   `export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; errorMessage: string | null }>`
    *   `static getDerivedStateFromError(error: unknown)` returns `{ hasError: true, errorMessage }`.
    *   `componentDidCatch(error: Error, errorInfo: React.ErrorInfo)` logs the error and component stack via `console.error`.
    *   Fallback UI renders `<div role="alert" className="hf-error-boundary-card">` with the error message and two recovery actions: `"Return to Queen's Chamber"` (pushes `/hive/queen`, clears error state, and dispatches `new PopStateEvent("popstate")`) and `"Reload Application"` (`window.location.assign("/hive/queen")`).

#### 4. `./frontend/src/main.tsx` [Modify]
*   **Rationale**: Wraps the root `<App />` tree inside `<ErrorBoundary>` so runtime rendering errors anywhere in the application are caught.
*   **Changes**:
    *   Import `ErrorBoundary` from `./components/ErrorBoundary` and wrap `<App />` inside `<ErrorBoundary>` within `<React.StrictMode>`.

#### 5. `./frontend/src/App.tsx` [Modify]
*   **Rationale**: Synchronizes the `/preview/spatial` route (and legacy `?preview=spatial` query parameter) with `window.history` and `document.title`.
*   **Changes**:
    *   Initialize existing `[showPreview, setShowPreview]` state (`line 7`) via `isSpatialPreviewLocation(window.location)`.
    *   Add a `useEffect` listening to `window` `popstate` that updates `setShowPreview(isSpatialPreviewLocation(window.location))`.
    *   When `showPreview` is true on mount, normalize legacy `/?preview=spatial` to `/preview/spatial` using `window.history.replaceState(null, "", "/preview/spatial")` and set `document.title = "Spatial Preview — Agents Swarm"`.
    *   In `onBackToProduction`, call `window.history.pushState(null, "", "/hive/queen")` before `setShowPreview(false)`.

*   **Phase 1 Checkpoint**: Run `npm --prefix frontend run build` to verify TypeScript compilation of `routing.ts`, `ErrorBoundary.tsx`, `main.tsx`, and `App.tsx` with zero type errors.

--------------------------------------------------------------------------------

### Phase 2: Workspace History Sync, Settings Tab Binding, Escape Precedence & Institutional Footer

#### 6. `./frontend/src/components/HiveSettingsView.tsx` [Modify]
*   **Rationale**: Enables two-way synchronization between the Settings category rail and `/settings/<tab>` URLs, and prevents pressing `Escape` inside an overlay modal from also closing the underlying Settings view.
*   **Changes**:
    *   Import `SettingsTabId` from `../utils/routing` (re-exporting `type { SettingsTabId }` from `HiveSettingsView.tsx` so existing imports remain unbroken).
    *   Extend `HiveSettingsViewProps` with `onTabChange?: (tab: SettingsTabId) => void` and `disableEscapeClose?: boolean`.
    *   Add `useEffect(() => { setActiveTab(initialTab); }, [initialTab]);` so browser Back/Forward updates `activeTab`.
    *   In the global `Escape` key `useEffect` (`lines 616-624`), guard with `if (disableEscapeClose || e.defaultPrevented) return;` before calling `onClose()`.
    *   In the category rail button `onClick` handler (`line 878`), invoke `setActiveTab(item.id); onTabChange?.(item.id);`.

#### 7. `./frontend/src/components/ScoutProfileModal.tsx` [Modify]
*   **Rationale**: Ensures pressing `Escape` while `ScoutProfileModal` is open closes only the modal and stops propagation to parent listeners, and exposes `aria-labelledby` on the dialog container.
*   **Changes**:
    *   Update the existing `Escape` `useEffect` (`lines 527-535`) to register `window.addEventListener("keydown", onKeyDown, true)` on capture phase and call `ev.preventDefault(); ev.stopPropagation(); onClose();` when `ev.key === "Escape"`.
    *   Add `id="scout-profile-modal-title"` to the modal header title element and `aria-labelledby="scout-profile-modal-title"` on the `<div role="dialog" aria-modal="true">` container (`line 614`).

#### 8. `./frontend/src/components/OnboardingModal.tsx` [Modify]
*   **Rationale**: Ensures pressing `Escape` while `OnboardingModal` is open (`isOpen === true`) closes only the modal and marks the event as handled, and adds standard dialog ARIA attributes.
*   **Changes**:
    *   Above the early return `if (!isOpen) return null;` (`line 263`), add a `useEffect` active when `isOpen` is true that listens for `keydown` `Escape` on capture phase (`true`), calls `e.preventDefault()`, `e.stopPropagation()`, and invokes `onClose()`.
    *   Add `role="dialog"`, `aria-modal="true"`, and `aria-labelledby="onboarding-modal-title"` to the modal container (`line 467`) and `id="onboarding-modal-title"` to the `<h2>` heading (`line 475`).

#### 9. `./frontend/src/components/HiveWorkspace.tsx` [Modify]
*   **Rationale**: Connects `ActiveRoute` to browser History API (`pushState`, `replaceState`, `popstate`), updates `document.title`, renders the in-shell 404 fallback card for unknown paths, and adds the institutional footer with accessible `Terms of Use`, `Privacy Policy`, and `Documentation` modals.
*   **Changes**:
    *   Replace the local `ActiveRoute` definition (`lines 21-25`) with imports (`ActiveRoute`, `FooterModalId`, `HiveSubTabId`, `SettingsTabId`, `getPreservedSearch`, `getRouteTitle`, `parseRouteFromLocation`, `routeToPath`) from `../utils/routing`, and replace the inline `useState<ActiveRoute>(() => ...)` initializer (`lines 366-388`) with `useState<ActiveRoute>(() => parseRouteFromLocation(window.location))`.
    *   Update the existing `navigate(next: ActiveRoute, options?: { replace?: boolean })` helper (`lines 701-715`) in-place so it updates `lastWorkspaceRoute` only when `next.macro === "hive" || next.macro === "gardens"`, updates `route` (preserving `document.startViewTransition`), and calls `window.history.pushState` / `replaceState` when `window.location.pathname !== routeToPath(next)`.
    *   Add a mount `useEffect` that normalizes legacy/root paths (`/`, `/hive`, `/settings`, `/?view=...`, `/#...`) to their canonical `routeToPath(route) + getPreservedSearch(window.location.search)` via `window.history.replaceState` when `route.macro !== "not_found"`.
    *   Add a `popstate` `useEffect` that calls `setRoute(parseRouteFromLocation(window.location))`.
    *   Add a `document.title` `useEffect` that looks up `const matchedGardenName = route.macro === "gardens" && route.sub !== "new" ? gardens.find((g) => g.id === route.sub)?.name : undefined;` and sets `document.title = getRouteTitle(route, matchedGardenName)`.
    *   Pass `onTabChange={(tab) => navigate({ macro: "settings", sub: tab })}` and `disableEscapeClose={Boolean(profileModalBee || activeFooterModal)}` to `<HiveSettingsView />`.
    *   Guard the Colony Mode status strip (`line 1629`) with `route.macro !== "settings" && route.macro !== "not_found"`.
    *   When `route.macro === "not_found"`, render `<section className="hf-not-found-card" role="region" aria-labelledby="hf-not-found-title">` inside `<main className="hf-stage">` (`line 1596`) displaying the unmatched path `route.path` and a `"Return to Queen's Chamber"` button calling `navigate({ macro: "hive", sub: "queen" })`.
    *   Define `FOOTER_MODAL_CONTENT: Record<FooterModalId, { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }>` with:
        *   `terms`: Title `"Terms of Use"`, Subtitle `"Operational Governance & Authorized Evaluation Scope"`, Sections: (1) `"1. Authorized Surface Evaluation"` (scouts and gardens may only target conversational endpoints owned or explicitly authorized by the operator), (2) `"2. Rate Limiting & Biomimetic Jitter"` (operators must preserve human-paced jitter and cooldown thresholds to avoid service disruption), (3) `"3. Local Execution Responsibility"` (operator assumes full responsibility for credentials and API keys configured in local environments).
        *   `privacy`: Title `"Privacy Policy"`, Subtitle `"Data Minimization, Local Storage & LGPD Boundaries"`, Sections: (1) `"1. Local-First Telemetry & Ledger"` (mission transcripts, Honeycomb Ledger checkpoints, and garden configurations are persisted locally on the operator host), (2) `"2. Credential & PII Masking"` (API keys are masked in UI responses and CPF/account probes in Stage 3 enforce synthetic test fixtures and PII redaction), (3) `"3. Third-Party Model & Bridge Providers"` (prompts and responses traverse only the LLM and WhatsApp bridge endpoints explicitly configured under Settings).
        *   `documentation`: Title `"Documentation"`, Subtitle `"Architecture Reference, Navigation Routes & CLI Quickstart"`, Sections: (1) `"1. Spatial Workspace & URL Taxonomy"` (documents `/hive/queen`, `/hive/swarm`, `/hive/incubator`, `/gardens/<id>`, `/settings/<tab>`, and `/preview/spatial`), (2) `"2. Queen, Scouts & Gardens Lifecycle"` (explains the 4-stage conversational surface probe pipeline and LangGraph blueprint execution), (3) `"3. Model A & Development Runtime"` (documents running Vite on `:5173` during development and serving `frontend/dist` directly from FastAPI on `:8090` after `npm --prefix frontend run build`).
    *   Append `<footer className="hf-footer" role="contentinfo">` at the bottom of `<main className="hf-stage">` with copyright text and three `<button type="button" className="hf-footer-link">` triggers (`Terms of Use`, `Privacy Policy`, `Documentation`) setting `activeFooterModal`.
    *   When `activeFooterModal !== null`, render an accessible modal overlay (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="hf-legal-modal-title"`) with capture-phase `Escape` key dismissal (`e.preventDefault()`, `e.stopPropagation()`, `setActiveFooterModal(null)`).

#### 10. `./frontend/src/styles/hive.css` [Modify]
*   **Rationale**: Styles the institutional footer, legal/documentation modal dialog, `ErrorBoundary` fallback card, and in-shell 404 route card using the `:root` parchment design tokens defined at `lines 49-76` (`--paper`, `--card`, `--raised`, `--line`, `--line-strong`, `--ink`, `--ink2`, `--ink3`, `--accent-fill`, `--accent-ink`, `--honey`).
*   **Changes**:
    *   Add CSS rules for `.hf-footer`, `.hf-footer-inner`, `.hf-footer-links`, `.hf-footer-link`, `.hf-legal-modal-backdrop`, `.hf-legal-modal`, `.hf-not-found-card`, and `.hf-error-boundary-card`.

*   **Phase 2 Checkpoint**: Run `npm --prefix frontend run build` to verify the full React bundle compiles cleanly into `frontend/dist/`.

--------------------------------------------------------------------------------

### Phase 3: FastAPI Model A SPA Catch-All & Backend Automated Tests

#### 11. `./agents_swarm/server/app.py` [Modify]
*   **Rationale**: Enables the FastAPI server (`:8090`) to serve compiled static assets from `frontend/dist` and return `frontend/dist/index.html` (`200 OK`) for client SPA routes while preserving `404 application/json` responses on unknown `/api/*` and `/ws/*` paths.
*   **Changes**:
    *   Import `FileResponse` from `fastapi.responses`.
    *   Add `DEFAULT_FRONTEND_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"`.
    *   Update `create_app` (`lines 265-271`) to `def create_app(ledger: HoneycombLedger | None = None, queen: QueenController | None = None, scheduler: SandboxGardenScheduler | None = None, inspector: InspectorService | None = None, settings: HiveSettings | None = None, frontend_dist_dir: Path | None = None) -> FastAPI:`.
    *   At the end of `create_app()` (after all `/api/*` and `/ws/hive` routes), register `@app.get("/{full_path:path}", include_in_schema=False) async def serve_spa_or_static(full_path: str) -> FileResponse:`:
        *   Normalize `cleaned = full_path.strip("/")`.
        *   If `cleaned == "api" or cleaned.startswith("api/") or cleaned == "ws" or cleaned.startswith("ws/")`, raise `HTTPException(status_code=404, detail="Not Found")`.
        *   Resolve `dist_root = (frontend_dist_dir or DEFAULT_FRONTEND_DIST_DIR).resolve()` and `index_file = dist_root / "index.html"`.
        *   If `not index_file.is_file()`, raise `HTTPException(status_code=404, detail="Not Found")`.
        *   If `cleaned` is non-empty, compute `candidate = (dist_root / cleaned).resolve()`. If `candidate.is_relative_to(dist_root)` and `candidate.is_file()`, return `FileResponse(candidate)`.
        *   Return `FileResponse(index_file)`.

#### 12. `./tests/test_spa_static_serving.py` [Create]
*   **Rationale**: Verifies the FastAPI Model A SPA static serving contract, API/WS `404` JSON preservation, path traversal protection, and graceful fallback when `frontend_dist_dir` is absent.
*   **Test Cases**:
    *   `test_spa_routes_return_index_html_when_dist_present(tmp_path)`: Creates a temporary `dist/index.html` and `dist/assets/app.js`, passes `frontend_dist_dir=dist` to `create_app()`, and asserts `GET /`, `GET /hive/queen`, `GET /gardens/sandbox`, `GET /settings/channels`, and `GET /unknown-client-path` all return `200 OK` with `index.html` content (`text/html`), while `GET /assets/app.js` returns `app.js` content.
    *   `test_api_and_ws_unknown_routes_preserve_json_404(tmp_path)`: Asserts `GET /api/unknown` and `GET /ws/unknown` return `404` with JSON `{"detail": "Not Found"}` even when `dist/index.html` exists.
    *   `test_path_traversal_does_not_escape_dist_root(tmp_path)`: Creates a secret file outside `dist_root` and asserts `GET /..%2Fsecret.txt` never serves the outside file.
    *   `test_missing_dist_dir_returns_404_without_startup_error(tmp_path)`: Passes a non-existent `frontend_dist_dir` to `create_app()` and asserts `GET /api/hive/snapshot` and `GET /api/settings` still return `200 OK` while `GET /hive/queen` returns `404`.

*   **Phase 3 Checkpoint**: Run `pytest tests/test_spa_static_serving.py` and the existing backend test suite to verify all tests pass.

### Verification Plan

1.  **Frontend Type & Production Build Verification**:
    *   Execute `npm --prefix frontend run build` and verify exit code `0` and generation of `frontend/dist/index.html`.
2.  **Backend Unit & Integration Suite**:
    *   Execute `pytest tests/test_spa_static_serving.py` to validate SPA deep-link serving, static asset resolution, path traversal containment, and `/api/*` `404` JSON preservation.
3.  **End-to-End Routing, Title, 404, Escape & Footer Verification**:
    *   Verify all canonical paths (`/hive/queen`, `/hive/swarm`, `/hive/incubator`, `/gardens/new`, `/gardens/sandbox`, `/settings/onboarding`, `/settings/channels`, `/preview/spatial`), legacy aliases (`/?view=settings`, `/?view=sandbox`), unknown path 404 fallback (`/unknown-route`), `Escape` key modal precedence over `HiveSettingsView`, and institutional footer modals (`Terms of Use`, `Privacy Policy`, `Documentation`).

*Drafted with EGM*
