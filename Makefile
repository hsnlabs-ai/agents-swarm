.PHONY: help install dev test lint typecheck build docker-up docker-down clean

PYTHON ?= .venv/bin/python
PYTEST ?= .venv/bin/pytest
RUFF ?= .venv/bin/ruff

help: ## Show available developer commands
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-16s\033[0m %s\n", $$1, $$2}'

install: ## Install Python, Frontend, and WhatsApp Bridge dependencies
	python3 -m venv .venv
	$(PYTHON) -m pip install --upgrade pip
	$(PYTHON) -m pip install -e ".[dev]"
	npm --prefix frontend ci
	npm --prefix whatsapp_bridge ci

dev: ## Start full local development stack (Backend :18090, Bridge :13100, Frontend :15173)
	./scripts/dev.sh start

test: ## Run offline pytest suite and syntax checks
	$(PYTEST) -q
	node --check whatsapp_bridge/server.mjs

lint: ## Run Ruff linter across Python packages and tests
	$(RUFF) check agents_swarm tests packages

typecheck: ## Run TypeScript typechecking on Frontend
	npm --prefix frontend run typecheck

build: ## Build production Frontend bundle
	npm --prefix frontend run build

docker-up: ## Start containerized stack via Docker Compose
	docker compose up --build -d

docker-down: ## Stop containerized stack
	docker compose down

clean: ## Remove build artifacts and caches
	rm -rf .pytest_cache .ruff_cache frontend/dist build dist *.egg-info
