FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache curl

COPY package*.json ./
RUN npm ci --omit=dev

COPY server.mjs ./

RUN mkdir -p /app/.baileys_sessions \
    && chown -R node:node /app

USER node

EXPOSE 3001

ENV NODE_ENV=production \
    PORT=3001 \
    WA_BRIDGE_PORT=3001 \
    WA_BRIDGE_HOST=0.0.0.0 \
    BAILEYS_SESSIONS_DIR=/app/.baileys_sessions

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS http://127.0.0.1:3001/api/health || curl -fsS http://127.0.0.1:3001/health || exit 1

CMD ["node", "server.mjs"]
