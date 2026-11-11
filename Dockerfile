# ==============================================================================
# Stage 1: Build React + Vite Frontend
# ==============================================================================
FROM node:22-alpine AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ==============================================================================
# Stage 2: Python 3.11 Runtime (FastAPI + LangGraph + Honeycomb SQLite WAL)
# ==============================================================================
FROM python:3.11-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_PYTHON_DOWNLOADS=never \
    UV_NO_CACHE=1 \
    PATH="/opt/venv/bin:$PATH" \
    HIVE_BIND_HOST=0.0.0.0 \
    HIVE_ENV_FILE=/app/data/.env \
    HONEYCOMB_DB_PATH=/app/data/honeycomb.sqlite3

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    sqlite3 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 hive \
    && useradd --uid 10001 --gid hive --shell /bin/bash --create-home hive

WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:0.11.21 /uv /usr/local/bin/uv
COPY VERSION VERSIONS.json pyproject.toml uv.lock README.md CHANGELOG.md langgraph.json ./
COPY agents_swarm/ ./agents_swarm/
COPY data/ ./data/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN uv sync --locked --no-dev --no-editable \
    && mkdir -p /app/data \
    && chown -R hive:hive /app

USER hive

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8090/api/hive/health || curl -fsS http://127.0.0.1:8090/api/onboarding/status || exit 1

CMD ["uvicorn", "agents_swarm.server.app:app", "--host", "0.0.0.0", "--port", "8090"]
