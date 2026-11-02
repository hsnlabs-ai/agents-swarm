# Changelog

Todas as mudanças relevantes deste projeto são documentadas neste arquivo automaticamente.

O formato segue o padrão [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
e este projeto adere ao [Semantic Versioning (SemVer)](https://semver.org/lang/pt-BR/)
combinado com [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/).

## [1.11.1] - 2026-11-02

### Maintenance (`chore` / `refactor`)
- chore(release): promove automaticamente Dev para Stable (:5173) a cada release

---

## [1.11.0] - 2026-11-02

### Added (`feat`)
- feat(marketplace): refactor Gardens Marketplace UI to monochrome HyperFrames Paper design, add sidebar menu entry, high-density 20-card grid, and market-standard filters/pagination

---

## [1.10.2] - 2026-11-02

### Fixed (`fix`)
- fix(macos): fix malformed CFBundleIdentifier tag in Info.plist of Agents Swarm.app

---

## [1.10.1] - 2026-11-02

### Fixed (`fix`)
- fix(macos): fix malformed CFBundleIdentifier tag in Info.plist of Agents Swarm.app

---

## [1.10.0] - 2026-11-02

### Added (`feat`)
- feat(marketplace): seed 342 verified corporate WhatsApp targets across 9 market verticals

---

## [1.9.1] - 2026-11-02

### Fixed (`fix`)
- fix(ui): align sidebar brand and footer layout, simplify credential pool header, and enforce scout codes

---

## [1.9.0] - 2026-11-02

### Added (`feat`)
- feat(gardens): add corporate WhatsApp marketplace, 7-vector discovery, 3-turn WAHA validator, and minimalist new garden UI

---

## [1.8.0] - 2026-11-02

### Added (`feat`)
- feat(gardens): add corporate WhatsApp marketplace, 7-vector discovery, 3-turn WAHA validator, and minimalist new garden UI

---

## [1.7.1] - 2026-11-02

### Fixed (`fix`)
- fix(ui): remove non-functional system update button and its backend/frontend traces

---

## [1.7.0] - 2026-11-02

### Added (`feat`)
- feat(stigmergy-mesh): add stigmergy-mesh biomimetic coordination and immune memory package

---

## [1.6.3] - 2026-11-02

### Fixed (`fix`)
- fix(inspector): filter synthetic WAHA ACKs from langgraph_topology sample responses

---

## [1.6.2] - 2026-11-02

### Fixed (`fix`)
- fix(inspector): filter synthetic WAHA ACKs from langgraph_topology sample responses

---

## [1.6.1] - 2026-11-02

### Documentation (`docs`)
- docs(self-healing): align package URLs, README, and specification with public GitHub and hsnlabs.ai

---

## [1.6.0] - 2026-11-02

### Added (`feat`)
- feat(hf): calibrate prod toxicity, semantic clustering, scout payloads and docs

---

## [1.5.0] - 2026-11-02

### Added (`feat`)
- feat(hf): calibrate prod toxicity, semantic clustering, scout payloads and docs

---

## [1.4.0] - 2026-11-02

### Added (`feat`)
- feat(self-healing): implement standalone swarm-self-healing package and integrate with agents-swarm

---

## [1.3.0] - 2026-11-02

### Added (`feat`)
- feat(hf): integrate local Hugging Face embeddings, Garak probes, Bertimbau toxicity, LongBench/WildJailbreak payloads, and FinePersonas pool

---

## [1.2.0] - 2026-11-02

### Added (`feat`)
- feat: implementa versionamento SemVer automático, GitHub Actions, hooks e badges na interface

---

## [1.1.0] - 2026-11-02

### Added (`feat`)
- Arquitetura macOS 24/7 (`LaunchAgents`), aplicativo nativo no Dock (`Agents Swarm.app`), atualizador in-app com promoção zero-downtime (`promote.sh`), bridge WhatsApp multi-scout e convergência UCB1 (`53a9449`).
- Sistema unificado de versionamento SemVer (`VERSION`, `/api/version` com `git_sha`, sincronização de manifestos e automação via GitHub Actions).

### Fixed (`fix`)
- Preservação da janela `NSWindow` ao fechar no macOS e restauração automática ao clicar no ícone do Dock (`98e8441`).

### Documentation (`docs`)
- Documentação do ciclo de vida do `Agents Swarm.app v1.1.0` no Dock e do atualizador in-app (`30db496`).
- Atualização da vitrine do `README.md` com GIFs interativos HyperFrames nas 4 câmaras (`430e8ca`).

---

## [1.0.0] - 2026-10-31

### Added (`feat`)
- Atualização completa da interface Spatial Hive, Queen's Chamber, Swarm, Incubator e Gardens (`ecd2622`).
- Lançamento do MVP completo do Agents Swarm: FastAPI + Honeycomb SQLite WAL + LangGraph Scouts + Inspector 4D + React Spatial Hive (`8fa22eb`).

### Fixed (`fix`)
- Adição dos estados `SATURATED` e `BLOCKED_HAZARD` em `RouteSaturationStatus` (`74af60d`).
