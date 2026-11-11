# Contributing to Agents Swarm

Thank you for your interest in contributing to **Agents Swarm** and its open-source ecosystem (`honeycomb-protocol`, `swarm-self-healing`, and `stigmergy-mesh`)!

This document outlines our local development setup, testing standards, and pull request workflow.

---

## 1. Prerequisites

- **Python:** `3.11+` (`uv` recommended for fast, reproducible environment management)
- **Node.js:** `22+` and `npm` (for the `React 19 + TypeScript + Vite` frontend and the `Baileys` WhatsApp Multi-Device Bridge)
- **SQLite:** `3.35+` (with WAL mode support)
- **Docker & Docker Compose:** *(Optional)* For containerized multi-service execution on Linux, macOS, or Windows WSL2

---

## 2. Local Development Setup

### Option A: Docker Compose (Quickest Cross-Platform Setup)

```bash
cp .env.example .env
docker compose up --build
```

- **FastAPI Backend & UI:** `http://127.0.0.1:8090`
- **WhatsApp Multi-Device Bridge:** `http://127.0.0.1:3001/qr`

### Option B: Native Development Environment (`uv` + `npm`)

```bash
# 1. Install Python packages (including standalone sub-packages and dev tools)
uv sync --all-extras
# Or via standard pip in a virtual environment:
python3 -m venv .venv
source .venv/bin/activate
pip install -e "./packages/honeycomb-protocol" \
            -e "./packages/swarm-self-healing" \
            -e "./packages/stigmergy-mesh" \
            -e ".[dev]"

# 2. Install Frontend & WhatsApp Bridge dependencies
npm --prefix frontend install
npm --prefix whatsapp_bridge install

# 3. Start the isolated development stack (:8091 Backend + :5174 Frontend)
./scripts/start_dev.sh
```

> **Note on Optional Neural ML Weights:** By default, `agents_swarm/embeddings.py` and `agents_swarm/security/toxicity.py` run deterministic, zero-network 384D embeddings and heuristic PT-BR toxicity scoring so tests finish in `< 4s` offline. To enable full PyTorch Hugging Face weights (`sentence-transformers` + `bertimbau`), install `pip install -e ".[ml]"` and set `USE_NEURAL_HF_MODELS=true` in `.env`.

---

## 3. Running Linting, Typechecks & Tests

Before submitting a Pull Request, verify that all checks pass locally:

```bash
# 1. Python linter (Ruff)
ruff check agents_swarm tests packages

# 2. Full automated test suite (Pytest — runs isolated in SIMULATED mode)
pytest -v

# 3. WhatsApp Bridge syntax verification
node --check whatsapp_bridge/server.mjs

# 4. Frontend TypeScript verification & production bundle build
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

All tests in `tests/` automatically use the `isolate_test_env` fixture (`tests/conftest.py`), which enforces `AI_PROVIDER=local_simulation` and `TRANSPORT_MODE=SIMULATED` so tests never leak `.env` credentials or make external network calls.

---

## 4. Conventional Commits & SemVer Policy

This repository uses automated **Semantic Versioning (SemVer)** driven by **Conventional Commits**. Both your commit messages and Pull Request titles must follow the format:

```text
<type>(<optional-scope>): <concise description in English>
```

| Prefix | SemVer Bump | Example |
| :--- | :--- | :--- |
| `feat:` / `feat(scope):` | **MINOR** (`1.x.0`) | `feat(inspector): add latency anomaly detector for vector collapse` |
| `fix:` / `perf:` | **PATCH** (`1.x.y`) | `fix(bridge): handle baileys socket reconnect on 515 stream error` |
| `docs:` / `refactor:` / `chore:` / `test:` | **PATCH** (`1.x.y`) | `docs(readme): document docker compose quickstart` |
| `feat!:` or `BREAKING CHANGE` | **MAJOR** (`X.0.0`) | `feat!(honeycomb): migrate envelope schema to v2` |

To synchronize version numbers across `VERSION`, `pyproject.toml` (root and `packages/*`), `agents_swarm/__init__.py`, `frontend/package.json`, and `whatsapp_bridge/package.json`, run:

```bash
./scripts/sync_version.sh <NEW_VERSION>
```

---

## 5. Pull Request & Governance Workflow

To maintain 24/7 stability across the macOS Stable instance (`:8090` / `:5173`), the external Vault (`~/.agents-swarm/`), and the WhatsApp Multi-Device Bridge (`:3001`), all collaborators and coding agents must follow this governance flow:

1. **Branch Isolation (No Direct Pushes to `main`):**
   - Always work on a dedicated branch (`feat/...`, `fix/...`, `docs/...`, `chore/...`).
   - Enable local Git hooks (`git config core.hooksPath .githooks`) so `.githooks/pre-commit`, `.githooks/commit-msg`, and `.githooks/pre-push` validate tests, Conventional Commits, and prevent accidental direct pushes to `main`.
2. **Never Bump `VERSION` or `VERSIONS.json` Inside a Pull Request:**
   - Do **not** manually edit `VERSION` or `VERSIONS.json` in feature/fix/docs branches. The CI pipeline (`ci.yml`) explicitly blocks PRs that touch these files.
   - Version increments, `CHANGELOG.md` entries, and Git tags are generated automatically after merge into `main` by `.github/workflows/semver-release.yml` (or by the repository owner via `./scripts/auto_commit_release.sh`).
3. **Automated Cloud AI Review (`PR-Agent` + `Gemini 3.8 Flash`):**
   - Opening a Pull Request automatically triggers `.github/workflows/pr-agent.yml` (`the-pr-agent/pr-agent@main` powered by `gemini/gemini-3.8-flash` in `pt-BR`).
   - Within ~30 seconds, the bot posts `/describe`, `/review`, and `/improve` inline comments checking SQLite Vault safety, WhatsApp Bridge isolation, and FastAPI/React contract parity.
   - You can interact with the reviewer in PR comments using `/review`, `/improve`, or `/ask "<question>"`.
4. **Owner Sign-Off Before Merge & Promotion:**
   - Even after CI and PR-Agent pass, **do not self-merge into `main`** without explicit review and approval from the project owner (`@hugosnascimento`, per `.github/CODEOWNERS`).
   - Promotion to the local 24/7 macOS Stable daemon (`./scripts/promote.sh`) is executed exclusively after owner approval.
