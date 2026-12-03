# Contributing to Agents Swarm

Thank you for your interest in contributing to **Agents Swarm**.

This repository uses two active branches:

- `main` (**Agents Swarm Alpha**): streamlined core runtime focused on `Sandbox`, `MCP Lab`, `Diagnostics`, and `Settings`.
- `playground`: extended workspace including `Queen's Chamber`, `Incubator Computer Use`, `Gardens Marketplace`, and experimental packages under `packages/`.

---

## 1. Prerequisites

- **Python:** `3.11+` with `uv`
- **Node.js:** `22+` and `npm` for the React + TypeScript + Vite frontend and the Baileys WhatsApp bridge
- **SQLite:** `3.35+` with WAL mode support
- **Docker & Docker Compose:** optional, for containerized runs

---

## 2. Local Development Setup

### Option A: Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

- **FastAPI Backend & UI:** `http://127.0.0.1:8090`
- **WhatsApp Multi-Device Bridge:** `http://127.0.0.1:3001/qr`

### Option B: Native Development Environment

```bash
# 1. Install locked Python, Frontend, and WhatsApp Bridge dependencies
uv sync --locked --extra dev
npm --prefix frontend ci
npm --prefix whatsapp_bridge ci

# 2. Enable local quality gate hooks
git config core.hooksPath .githooks

# 3. Start the local foreground stack (:8090 Backend + :5173 Frontend + :3001 Bridge)
./start_all.sh
```

You can also use `make install` and `make dev` for the isolated dev ports (`:8091` backend + `:5174` frontend).

---

## 3. Running Linting, Typechecks & Tests

Run all checks locally before opening a Pull Request:

```bash
# 1. Anti-cheat gate and Ruff linter
uv run python scripts/check_quality_gate_integrity.py
uv run ruff check agents_swarm tests scripts/check_quality_gate_integrity.py

# 2. Python static typecheck
uv run mypy agents_swarm --ignore-missing-imports

# 3. Offline Pytest suite (uses SIMULATED transport and local_simulation AI)
AI_PROVIDER=local_simulation TRANSPORT_MODE=SIMULATED LANGFUSE_ENABLED=false uv run pytest --cov=agents_swarm --cov-fail-under=60 -q

# 4. WhatsApp Bridge syntax verification
node --check whatsapp_bridge/server.mjs

# 5. Frontend TypeScript verification & production build
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

Or run everything at once with:

```bash
make gate
```

All tests in `tests/` automatically enforce `AI_PROVIDER=local_simulation` and `TRANSPORT_MODE=SIMULATED` via `tests/conftest.py`, so they run offline without leaking `.env` credentials.

---

## 4. Conventional Commits & SemVer Policy

Both commit messages and Pull Request titles must follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<optional-scope>): <concise description in English>
```

| Prefix | SemVer Bump | Example |
| :--- | :--- | :--- |
| `feat:` / `feat(scope):` | **MINOR** (`2.x.0`) | `feat(inspector): add latency anomaly detector for vector collapse` |
| `fix:` / `perf:` | **PATCH** (`2.x.y`) | `fix(bridge): handle baileys socket reconnect on 515 stream error` |
| `docs:` / `refactor:` / `chore:` / `test:` | **PATCH** (`2.x.y`) | `docs(readme): document docker compose quickstart` |
| `feat!:` or `BREAKING CHANGE` | **MAJOR** (`X.0.0`) | `feat!(honeycomb): migrate envelope schema to v3` |

---

## 5. Pull Request & Governance Workflow

1. **Branch Isolation:** Never push directly to `main`. Work on a dedicated branch (`feat/...`, `fix/...`, `docs/...`, `chore/...`).
2. **Do Not Manually Edit `VERSION`, `VERSIONS.json`, or `CHANGELOG.md` in PRs:** CI (`ci.yml`) blocks PRs that manually alter version manifests. Releases are generated automatically after merge by `semver-release.yml` or `./scripts/auto_commit_release.sh`.
3. **Automated Cloud Review (`PR-Agent`):** Pull Requests trigger `.github/workflows/pr-agent.yml` for automated review comments on SQLite Vault safety, WhatsApp Bridge isolation, and API contract parity.
4. **Owner Sign-Off:** Merge into `main` requires owner review per `.github/CODEOWNERS`.
