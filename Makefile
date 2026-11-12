.PHONY: help install dev test lint typecheck audit gate build docker-up docker-down clean

PYTHON ?= .venv/bin/python
PYTEST ?= .venv/bin/pytest
RUFF ?= .venv/bin/ruff
MYPY ?= .venv/bin/mypy

help: ## Show available developer commands
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-16s\033[0m %s\n", $$1, $$2}'

install: ## Install Python, Frontend, and WhatsApp Bridge dependencies
	python3 -m venv .venv
	$(PYTHON) -m pip install --upgrade pip
	$(PYTHON) -m pip install -e ".[dev]"
	npm --prefix frontend ci
	npm --prefix whatsapp_bridge ci
	git config core.hooksPath .githooks

dev: ## Start full local development stack (Backend :18090, Bridge :13100, Frontend :15173)
	./scripts/dev.sh start

test: ## Run offline pytest suite with coverage gate (>= 60%) and syntax checks
	PYTHONPATH=. AI_PROVIDER=local_simulation TRANSPORT_MODE=SIMULATED $(PYTEST) --cov=agents_swarm --cov-fail-under=60 -q
	node --check whatsapp_bridge/server.mjs

lint: ## Run Ruff linter and Anti-Cheat AST checks
	$(PYTHON) scripts/check_quality_gate_integrity.py
	$(RUFF) check agents_swarm tests scripts/check_quality_gate_integrity.py

typecheck: ## Run Mypy on Python backend and TypeScript tsc on Frontend
	$(MYPY) agents_swarm --ignore-missing-imports
	npm --prefix frontend run typecheck

audit: ## Audit Python (pip-audit) and Node.js (npm audit) dependencies for CVEs
	uv pip compile pyproject.toml --extra dev -o /tmp/swarm_audit_reqs.txt -q
	$(PYTHON) -m pip_audit -r /tmp/swarm_audit_reqs.txt
	npm --prefix frontend audit --audit-level=high
	npm --prefix whatsapp_bridge audit --audit-level=high

gate: lint typecheck audit test build ## Run full deterministic Quality Gate locally

build: ## Build production Frontend bundle
	npm --prefix frontend run build

docker-up: ## Start containerized stack via Docker Compose
	docker compose up --build -d

docker-down: ## Stop containerized stack
	docker compose down

clean: ## Remove build artifacts and caches
	rm -rf .pytest_cache .ruff_cache .mypy_cache .coverage frontend/dist build dist *.egg-info
