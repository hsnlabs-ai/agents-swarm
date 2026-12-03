# Changelog

All notable changes to **Agents Swarm Alpha** (2.x Production Lineage) are documented in this file.
For the archived `1.x` experimental lineage, see the `CHANGELOG.md` on the [`playground` branch](https://github.com/hsnlabs-ai/agents-swarm/blob/playground/CHANGELOG.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning (SemVer)](https://semver.org/spec/v2.0.0.html)
combined with [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

## [2.17.6] - 2026-12-03

**Macro-Funcionalidades atualizadas**: `platform` (`v1.11.2` -> `v1.11.3`)

### Documentation (`docs`)
- docs(onboarding): fix uv.lock sync, contributor guide, use cases, and remove legacy bloat

---

## [2.17.5] - 2026-12-03

**Macro-Funcionalidades atualizadas**: `honeycomb` (`v1.2.0` -> `v1.2.1`), `platform` (`v1.11.1` -> `v1.11.2`)

### Maintenance (`chore` / `refactor`)
- chore(security): sanitize personal numbers, local paths, and case study docs

---

## [2.17.4] - 2026-12-03

**Macro-Funcionalidades atualizadas**: `bridge` (`v1.1.0` -> `v1.1.1`)

### Maintenance (`chore` / `refactor`)
- style(design): align brand assets, paper wireframe screenshots, and UI tokens

---

## [2.17.3] - 2026-11-15

### Fixed (`fix`)
- fix(mcp): remove endpoint meta and guardrail strip clutter

---

## [2.17.2] - 2026-11-15

**Macro-Funcionalidades atualizadas**: `platform` (`v1.11.0` -> `v1.11.1`)

### Maintenance (`chore` / `refactor`)
- refactor(mcp): declutter workbench chrome and add resource read simulator

---

## [2.17.1] - 2026-11-15

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.8.0` -> `v1.8.1`)

### Maintenance (`chore` / `refactor`)
- refactor(mcp): redesign MCP Lab as interactive 3-column Workbench

---

## [2.17.0] - 2026-11-15

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.7.0` -> `v1.8.0`), `platform` (`v1.10.1` -> `v1.11.0`)

### Added (`feat`)
- feat(mcp): add local stdio MCP server and visual MCP Lab UI

---

## [2.16.2] - 2026-11-12

**Macro-Funcionalidades atualizadas**: `platform` (`v1.10.0` -> `v1.10.1`)

### Fixed (`fix`)
- fix(ci): isolate GIT_DIR env in red-team git fixtures and normalize PEP 440 versions

---

## [2.16.1] - 2026-11-12

### Fixed (`fix`)
- fix(ci): strip editable subpackage entries before pip-audit check

---

## [2.16.0] - 2026-11-12

### Added (`feat`)
- feat(ci): enforce deterministic anti-cheat, mypy typecheck, coverage floor, and supply-chain CVE gates

---

## [2.15.5] - 2026-11-11

### Fixed (`fix` / `perf`)
- fix(promote): avoid bash 3.2 unbound empty array in healthcheck when HIVE_API_KEY is unset (`0ef22e2`)

---

## [2.15.4] - 2026-11-11

### Fixed (`fix` / `perf`)
- fix(security): enforce strict HIVE_API_KEY validation on /ws/hive without Origin bypass (`cefdb7e`)
- fix(server): implement P0.1-P0.3 production hardening and Queen progress sync (`8513bce`)

### Maintenance & Internal (`chore` / `refactor`)
- Merge pull request #12 from hsnlabs-ai/fix/p0-pre-prod-hardening (`b9011d5`)

---

## [2.15.3] - 2026-11-11

### Maintenance & Internal (`chore` / `refactor`)
- ci(governance): add Gemini 3.8 PR-Agent review workflow and PR version guardrails (`ac49cf3`)

---

## [2.15.2] - 2026-11-11

### Fixed (`fix`)
- fix(docker): package release notes and refresh operations guides

---

## [2.15.1] - 2026-11-10

### Maintenance & Internal (`chore` / `refactor`)
- chore(deps): update uv.lock with 2.15.0-alpha.1 release version (`0206c9b`)

---

## [2.15.0-alpha.1] - 2026-11-10

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.6.0` -> `v1.7.0`), `platform` (`v1.8.0` -> `v1.9.0`)

### Added (`feat`)
- feat(ui): update button searching flow with latest version feedback and restart update cycle

---

## [2.14.0-alpha.3] - 2026-11-10

### Fixed (`fix`)
- fix(frontend): deduplicate react instances and preserve symlinks in vite config

---

## [2.14.0-alpha.2] - 2026-11-10

### Fixed (`fix`)
- fix(draw): make onSendDrawing callback optional in DrawWithAgentModal

---

## [2.14.0-alpha.1] - 2026-11-10

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.5.0` -> `v1.6.0`), `platform` (`v1.7.0` -> `v1.8.0`)

### Added (`feat`)
- feat(ui): add sidebar updates button with progress restart flow and clean footer

---

## [2.13.0-alpha.1] - 2026-11-10

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.4.4` -> `v1.5.0`), `platform` (`v1.6.1` -> `v1.7.0`)

### Added (`feat`)
- feat(ui): add whats new modal and draw with framey annotation tool

---

## [2.12.0-alpha.5] - 2026-11-09

### Fixed (`fix`)
- fix(docker): build Alpha image from locked dependencies

---

## [2.12.0-alpha.4] - 2026-11-09

### Documentation (`docs`)
- docs(operacao): rebuild guides and define pre-production gates

---

## [2.12.0-alpha.3] - 2026-11-09

### Documentation (`docs`)
- docs(operacao): refresh guides after main integration

---

## [2.12.0-alpha.2] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `platform` (`v1.6.0` -> `v1.6.1`)

### Fixed (`fix`)
- fix(release): support prerelease tags when computing next semver in github actions

---

## [2.12.0-alpha.1] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `platform` (`v1.5.3` -> `v1.6.0`)

### Added (`feat`)
- feat(guardrails): add deterministic pre-commit hook and release preflight gates

---

## [2.11.0-alpha.9] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `platform` (`v1.5.2` -> `v1.5.3`)

### Fixed (`fix`)
- fix(config): ensure model sync works with empty env vars in clean CI

---

## [2.11.0-alpha.8] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `platform` (`v1.5.1` -> `v1.5.2`), `scouts_studio` (`v1.1.0` -> `v1.1.1`)

### Fixed (`fix`)
- fix(lint): fix ruff format and sort imports across swarm modules

---

## [2.11.0-alpha.7] - 2026-11-09

### Fixed (`fix`)
- fix(ci): remove obsolete packages from dependencies to restore clean CI resolution

---

## [2.11.0-alpha.6] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `platform` (`v1.5.0` -> `v1.5.1`)

### Fixed (`fix`)
- fix(app): remove top accessory bar and clean window titlebar from native mac apps

---

## [2.11.0-alpha.5] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.4.3` -> `v1.4.4`)

### Fixed (`fix`)
- fix(docs): direcionar link de documentacao para o repositorio github do projeto

---

## [2.11.0-alpha.4] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.4.2` -> `v1.4.3`)

### Fixed (`fix`)
- fix(ui): posicionar menus diagnostics e settings logo abaixo do ultimo item da sidebar

---

## [2.11.0-alpha.3] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.4.1` -> `v1.4.2`)

### Fixed (`fix`)
- fix(ui): remove duplicate mockup macbook titlebar and traffic lights

---

## [2.11.0-alpha.2] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.4.0` -> `v1.4.1`)

### Fixed (`fix`)
- fix(i18n): translate scout and whatsapp qr buttons to english

---

## [2.11.0-alpha.1] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.3.1` -> `v1.4.0`), `platform` (`v1.4.0` -> `v1.5.0`)

### Added (`feat`)
- feat(i18n): standardize 100% of preflight diagnostics and hive interface to english

---

## [2.10.0-alpha.2] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.3.0` -> `v1.3.1`)

### Fixed (`fix`)
- fix(ui): harmoniza diagnostico pre-flight com progresso real e contexto de ambiente

---

## [2.10.0-alpha.1] - 2026-11-09

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.2.0` -> `v1.3.0`), `platform` (`v1.3.1` -> `v1.4.0`)

### Added (`feat`)
- feat(system): add pre-flight system verification engine and startup diagnostics modal

---

## [2.9.0-alpha.2] - 2026-11-08

**Macro-Funcionalidades atualizadas**: `platform` (`v1.3.0` -> `v1.3.1`)

### Fixed (`fix`)
- fix(observability): move Langfuse to port 3030, auto-seed keys, and enable public trace links

---

## [2.9.0-alpha.1] - 2026-11-08

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.1.2` -> `v1.2.0`), `honeycomb` (`v1.0.0` -> `v1.1.0`), `platform` (`v1.2.0` -> `v1.3.0`), `queen` (`v1.1.0` -> `v1.2.0`), `scouts_studio` (`v1.0.2` -> `v1.1.0`)

### Added (`feat`)
- feat(observability): integrate Langfuse tracing and token auditing

---

## [2.8.0-alpha.5] - 2026-11-08

### Documentation (`docs`)
- docs(operacao): document architecture and production testing plan

---

## [2.8.0-alpha.4] - 2026-11-08

**Macro-Funcionalidades atualizadas**: `scouts_studio` (`v1.0.1` -> `v1.0.2`)

### Fixed (`fix`)
- fix(studio): fix iframe head requests, same-origin proxy, and queen title overflow

---

## [2.8.0-alpha.3] - 2026-11-08

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.1.1` -> `v1.1.2`), `scouts_studio` (`v1.0.0` -> `v1.0.1`)

### Fixed (`fix`)
- fix(ui): restore native LangGraph Studio blueprint with live daemon toggle

---

## [2.8.0-alpha.2] - 2026-11-08

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.1.0` -> `v1.1.1`)

### Fixed (`fix`)
- fix(ui): prevent sidebar brand version badge overflow and header collision

---

## [2.8.0-alpha.1] - 2026-11-08

**Macro-Funcionalidades atualizadas**: `platform` (`v1.1.0` -> `v1.2.0`), `queen` (`v1.0.0` -> `v1.1.0`)

### Added (`feat`)
- feat(genai): replace google-genai SDK with unified httpx OpenAI-compatible gateway

---

## [2.7.0-alpha.1] - 2026-11-08

**Macro-Funcionalidades atualizadas**: `garden_ui` (`v1.0.0` -> `v1.1.0`), `platform` (`v1.0.0` -> `v1.1.0`)

### Added (`feat`)
- feat(platform): add automated macro-feature SemVer versioning in VERSIONS.json

---

## [2.6.0-alpha.5] - 2026-11-07

### Maintenance (`chore` / `refactor`)
- refactor(studio): remove redundant custom header bar above embedded LangGraph Studio iframe

---

## [2.6.0-alpha.4] - 2026-11-07

### Fixed (`fix`)
- fix(studio): bind canonical thread UUID immediately on scout switch

---

## [2.6.0-alpha.3] - 2026-11-07

### Fixed (`fix`)
- fix(studio): fix case-insensitive scout selection when switching studio threads

---

## [2.6.0-alpha.2] - 2026-11-07

### Fixed (`fix`)
- perf(studio): auto-fit graph nodes, collapse input drawer, and hide cloud rail in iframe

---

## [2.6.0-alpha.1] - 2026-11-07

### Added (`feat`)
- feat(studio): default embedded LangGraph Studio and header to light theme

---

## [2.5.0-alpha.2] - 2026-11-07

### Fixed (`fix`)
- fix(studio): fix embedded LangGraph Studio iframe mock schemas and dark mode

---

## [2.5.0-alpha.1] - 2026-11-07

### Added (`feat`)
- feat(studio): embed official LangGraph Studio iframe via local desktop-mode proxy and compact input schema

---

## [2.4.0-alpha.1] - 2026-11-07

### Added (`feat`)
- feat(studio): integrate official langgraph dev :2024 server and LangSmith Studio thread bridge

---

## [2.3.0-alpha.1] - 2026-11-07

### Added (`feat`)
- feat(ui): redesign ScoutLangGraphBlueprint with authentic LangGraph Studio 3-column dark UI and schema endpoint

---

## [2.2.0-alpha.1] - 2026-11-07

### Added (`feat`)
- feat(scouts): refactor StateGraph with barrier_detector_router conditional edges and idempotency short-circuit

---

## [2.1.0-alpha.1] - 2026-11-07

### Added (`feat`)
- feat(egm): implement Ephemeral Context Wipe and Zero-Context Goldfish Convergence Judge

---

## [2.0.0-alpha.6] - 2026-11-07

### Maintenance (`chore` / `refactor`)
- refactor(blueprint): render deterministic Scout LangGraph StateGraph and harness per selected Scout

---

## [2.0.0-alpha.5] - 2026-11-07

### Maintenance (`chore` / `refactor`)
- refactor(blueprint): render deterministic Scout LangGraph StateGraph and harness per selected Scout

---

## [2.0.0-alpha.4] - 2026-11-04

### Maintenance (`chore` / `refactor`)
- ci(alpha): remove deleted subpackages from github workflows and fix ruff lint

---

## [2.0.0-alpha.3] - 2026-11-04

### Maintenance (`chore` / `refactor`)
- ci(alpha): remove deleted subpackages from github workflows and fix ruff lint

---

## [2.0.0-alpha.2] - 2026-11-04

### Changed (`feat!`)
- `feat(alpha)`: Complete Zero-Bloat Garden-Centric Architecture for **Agents Swarm Alpha (`2.0.0-alpha.2`)** while keeping **Agents Swarm Playground (`1.19.0-playground.1`)** untouched:
  - **100% Garden-Centric UI**: Removed the `HIVE` macro section (`Queen's Chamber`, `Swarm`, and `Incubator`) from the sidebar; the app opens directly in `/gardens/sandbox` (or `/gardens/:id`) where Scout WhatsApp pairing, target bot configuration, 1-turn stage probes, 5-stage progressive campaigns, live conversation transcripts, and Inspector diagnostics operate in one unified view.
  - **Physical Removal of Incubator & Credential Pool**: Deleted `IncubatorPanel.tsx`, `agents_swarm/incubator/`, `agents_swarm/identity/`, CPF Mod-11 generator, IMAP OTP scraper, synthetic Signal Double Ratchet steps, RPG XP bars, and `Wax Cocoon / Sandbox Warmup / Adult Recovery` boards.
  - **Physical Removal of Gardens Marketplace**: Deleted `GardenMarketplaceModal.tsx`, `agents_swarm/catalog/`, the 342 corporate bots catalog, OSINT crawler, and background USync homologation loops; replaced with a clean inline modal (`New Garden`: Name, Target WhatsApp Number, Mission Description).
  - **Physical Removal of LangGraph Studio Blueprint & Dual-Bee Verification**: Deleted `GardenLangGraphBlueprint.tsx` and `infer_langgraph_topology` in `inspector/analyzer.py`; replaced dual-bee (`1/2 Pioneer` + `2/2 Verify`) stage checks with direct 1-Scout empirical validation (`20%` per validated stage across the 5 stages).
  - **Physical Removal of Auto-Modulation, Bandits & Heavy ML Dependencies**: Deleted `packages/stigmergy-mesh`, `packages/swarm-self-healing`, `packages/honeycomb-protocol`, `agents_swarm/embeddings.py`, `agents_swarm/garak_harness.py`, `agents_swarm/toxicity.py`, `agents_swarm/scheduler/`, `agents_swarm/sandbox/`, `agents_swarm/autofix.py`, thermal homeostasis loops, and UCB1 6-arm contextual bandits; stripped `sentence-transformers`, `transformers`, `torch`, and `garak` from `pyproject.toml`.

## [2.0.0-alpha.1] - 2026-11-04

### Added (`feat!`)
- `feat!(alpha)`: Launch **Agents Swarm Alpha (`2.0.0-alpha.1`)** streamlined production core (`P0` + `P1`) isolated from **Agents Swarm Playground (`1.19.0-playground.1`)**:
  - Separate branches (`main` for Alpha, `playground` for Playground) and SemVer pre-release channels (`-alpha.N` and `-playground.N`).
  - Separate SQLite WAL databases (`~/.agents-swarm/data/honeycomb.sqlite3` for Alpha and `~/.agents-swarm-playground/data/honeycomb.sqlite3` for Playground) while sharing the single active Baileys WhatsApp bridge on `:3001`.
  - Disable unsolicited background waves on boot (`auto_start_campaign_on_boot=False`), background 342-bot Marketplace homologation queue (`enable_marketplace_homologation=False`), artificial CPF gating on connected WhatsApp scouts, and simulated P2P sandbox warmup ticks (`enable_sandbox_p2p_warmup=False`).
  - Dual native macOS apps and custom icons (`/Applications/Agents Swarm Alpha.app` on `:5173`/`:8090` with Royal Blue/Emerald `ALPHA` icon, and `/Applications/Agents Swarm Playground.app` on `:5174`/`:8091` with Purple/Amber `PLAY` icon).
