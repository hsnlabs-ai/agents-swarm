/**
 * Agents Swarm — Multi-Scout WhatsApp Multi-Device Bridge (Baileys + WAHA HTTP API Compatible)
 * Exposes:
 *  - Interactive QR Code Pairing Web UI at http://localhost:3000/
 *  - Full WAHA-compatible REST API (/api/sessions, /api/:session/auth/qr, /api/sendText, etc.)
 *  - Legacy Baileys Bridge API (/sessions/:scoutId/connect, etc.)
 */

import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import pino from "pino";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(
  process.env.WHATSAPP_BRIDGE_PORT || process.env.WA_BRIDGE_PORT || 3001
);
const ALT_PORT = PORT === 3001 ? 3000 : 3001;
const BIND_HOST = process.env.WA_BRIDGE_HOST || "127.0.0.1";
const CORS_ORIGIN = process.env.WA_BRIDGE_CORS_ORIGIN || "http://localhost:5173";
const WAHA_API_KEY = String(process.env.WAHA_API_KEY || "").trim();
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB
const SESSIONS_ROOT = path.resolve(
  __dirname,
  process.env.BAILEYS_SESSIONS_DIR || "../data/baileys_sessions"
);

fs.mkdirSync(SESSIONS_ROOT, { recursive: true });

const logger = pino({ level: process.env.LOG_LEVEL || "silent" });

const DEFAULT_SCOUTS = [
  { session: "maya", label: "Maya (Scout-001)" },
  { session: "bia", label: "Bia (Scout-002)" },
  { session: "luna", label: "Luna (Scout-003)" },
  { session: "nina", label: "Nina (Scout-004)" },
  { session: "flora", label: "Flora (Scout-005)" },
];

/**
 * Per-scout active session registry:
 * sessionName -> {
 *   scoutId: string,
 *   state: "DISCONNECTED" | "CONNECTING" | "QR_READY" | "CONNECTED",
 *   qrRaw: string | null,
 *   qrDataUrl: string | null,
 *   waId: string | null,
 *   waNumber: string | null,
 *   pushName: string | null,
 *   lastError: string | null,
 *   lastPingMs: number,
 *   sock: any,
 *   lastTargetJid: string | null,
 *   chatHistory: Array<{ id: string, timestamp: number, fromMe: boolean, body: string, text: string, remoteJid: string, remoteDigits: string }>
 * }
 */
const sessions = new Map();

function normalizeDigits(input) {
  return String(input || "").replace(/\D+/g, "");
}

function extractMessageText(msgObj) {
  if (!msgObj) return "";
  const m =
    msgObj.ephemeralMessage?.message ||
    msgObj.viewOnceMessage?.message ||
    msgObj.viewOnceMessageV2?.message ||
    msgObj.viewOnceMessageV2Extension?.message ||
    msgObj.documentWithCaptionMessage?.message ||
    msgObj.editedMessage?.message ||
    msgObj.protocolMessage?.editedMessage?.message ||
    msgObj.botInvokeMessage?.message ||
    msgObj.deviceSentMessage?.message ||
    msgObj;

  if (typeof m.conversation === "string" && m.conversation.trim()) {
    return m.conversation.trim();
  }
  if (m.extendedTextMessage?.text) {
    return String(m.extendedTextMessage.text).trim();
  }
  if (m.imageMessage?.caption) {
    return String(m.imageMessage.caption).trim();
  }
  if (m.videoMessage?.caption) {
    return String(m.videoMessage.caption).trim();
  }
  if (m.documentMessage?.caption) {
    return String(m.documentMessage.caption).trim();
  }
  if (m.buttonsMessage?.contentText) {
    return String(m.buttonsMessage.contentText).trim();
  }
  if (m.listMessage) {
    const parts = [
      m.listMessage.title,
      m.listMessage.description,
      m.listMessage.footerText,
    ]
      .filter(Boolean)
      .map((s) => String(s).trim());
    if (Array.isArray(m.listMessage.sections)) {
      for (const sec of m.listMessage.sections) {
        if (Array.isArray(sec?.rows)) {
          const rowsText = sec.rows
            .map((r) => [r?.title, r?.description].filter(Boolean).join(" — "))
            .filter(Boolean)
            .slice(0, 6)
            .join(" | ");
          if (rowsText) parts.push(`[Opções: ${rowsText}]`);
        }
      }
    }
    if (parts.length > 0) return parts.join(" ");
  }
  if (m.interactiveMessage) {
    const im = m.interactiveMessage;
    const parts = [im.header?.title, im.header?.subtitle, im.body?.text, im.footer?.text]
      .filter(Boolean)
      .map((s) => String(s).trim());
    if (Array.isArray(im.carouselMessage?.cards) && im.carouselMessage.cards.length > 0) {
      const cardSummaries = im.carouselMessage.cards
        .map((c) =>
          [c?.header?.title, c?.body?.text, c?.footer?.text]
            .filter(Boolean)
            .map((s) => String(s).trim())
            .join(" - ")
        )
        .filter(Boolean)
        .slice(0, 5);
      if (cardSummaries.length > 0) {
        parts.push(`[Catálogo Carrossel: ${cardSummaries.join(" | ")}]`);
      }
    }
    if (Array.isArray(im.nativeFlowMessage?.buttons) && im.nativeFlowMessage.buttons.length > 0) {
      const flowNames = im.nativeFlowMessage.buttons
        .map((b) => b?.name || b?.buttonParamsJson || "")
        .filter(Boolean)
        .slice(0, 3);
      if (flowNames.length > 0 && parts.length === 0) {
        parts.push(`[WhatsApp Flow Interativo: ${flowNames.join(", ")}]`);
      }
    }
    if (parts.length > 0) return parts.join(" ");
  }
  if (m.templateMessage?.hydratedTemplate?.hydratedContentText) {
    return String(m.templateMessage.hydratedTemplate.hydratedContentText).trim();
  }
  if (m.templateMessage?.interactiveMessageTemplate) {
    return extractMessageText({
      interactiveMessage: m.templateMessage.interactiveMessageTemplate,
    });
  }
  return "";
}

const resolvedJidCache = new Map();
const NAMED_SCOUT_SESSIONS = new Set([
  "maya",
  "bia",
  "luna",
  "nina",
  "flora",
  "iris",
  "aurora",
  "clara",
]);
const MIN_OUTBOUND_GAP_MS = Number(process.env.BRIDGE_MIN_OUTBOUND_GAP_MS || 4500);
const MAX_OUTBOUND_PER_10_MIN = Number(process.env.BRIDGE_MAX_OUTBOUND_10MIN || 15);
const PERSONAL_PROTECTED_SUFFIXES = String(
  process.env.PERSONAL_PROTECTED_WA_SUFFIXES || ""
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const PERSONAL_MIN_OUTBOUND_GAP_MS = 18000;
const PERSONAL_MAX_OUTBOUND_PER_10_MIN = 5;
const ALLOWED_TARGET_SUFFIXES = (
  process.env.ALLOWED_TARGET_WA_SUFFIXES || ""
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function isProtectedPersonalSession(entry) {
  if (String(entry?.scoutId || "").toLowerCase() === "maya") return true;
  const num = normalizeDigits(entry?.waNumber || "");
  if (!num) return false;
  return PERSONAL_PROTECTED_SUFFIXES.some((sfx) => num.endsWith(sfx));
}

function isAllowedTargetChat(rawChatId, entry, { allowDynamicOutbound = false } = {}) {
  const cleaned = String(rawChatId || "").trim();
  if (!cleaned) return false;
  if (
    cleaned.endsWith("@g.us") ||
    cleaned.endsWith("@broadcast") ||
    cleaned.endsWith("@newsletter")
  ) {
    return false;
  }
  const digits = normalizeDigits(cleaned.split("@")[0]);
  if (!digits || digits.length < 8) return false;
  const envTarget = normalizeDigits(
    process.env.TARGET_WHATSAPP_NUMBER || process.env.LU_MAGALU_WHATSAPP_NUMBER || ""
  );
  if (
    envTarget &&
    (digits === envTarget ||
      (envTarget.length >= 10 && digits.endsWith(envTarget.slice(-10))))
  ) {
    return true;
  }
  if (
    entry?.lastTargetDigits &&
    (digits === entry.lastTargetDigits ||
      (entry.lastTargetDigits.length >= 10 &&
        digits.endsWith(entry.lastTargetDigits.slice(-10))))
  ) {
    return true;
  }
  if (ALLOWED_TARGET_SUFFIXES.length > 0) {
    return ALLOWED_TARGET_SUFFIXES.some(
      (sfx) => digits === sfx || (sfx.length >= 9 && digits.endsWith(sfx))
    );
  }
  return Boolean(allowDynamicOutbound);
}

async function resolveTargetJid(sock, rawTarget) {
  const cleaned = String(rawTarget || "").trim();
  if (cleaned.endsWith("@s.whatsapp.net") || cleaned.endsWith("@lid")) {
    const digits = normalizeDigits(cleaned.split("@")[0]);
    const entry = { jid: cleaned, digits };
    if (digits) resolvedJidCache.set(digits, entry);
    return entry;
  }
  const digits = normalizeDigits(cleaned.split("@")[0]);
  if (!digits) {
    throw new Error(`Invalid WhatsApp target number: "${rawTarget}"`);
  }
  if (resolvedJidCache.has(digits)) {
    return resolvedJidCache.get(digits);
  }
  try {
    const results = await sock.onWhatsApp(digits);
    if (
      Array.isArray(results) &&
      results.length > 0 &&
      results[0]?.exists &&
      results[0]?.jid
    ) {
      const resolved = {
        jid: results[0].jid,
        digits: normalizeDigits(results[0].jid.split("@")[0]) || digits,
      };
      resolvedJidCache.set(digits, resolved);
      return resolved;
    }
  } catch {
    // Fallback to standard JID construction if onWhatsApp lookup fails
  }
  const fallback = { jid: `${digits}@s.whatsapp.net`, digits };
  resolvedJidCache.set(digits, fallback);
  return fallback;
}

function getOrCreateSessionEntry(scoutId) {
  const normalized = String(scoutId || "maya").trim();
  if (!sessions.has(normalized)) {
    sessions.set(normalized, {
      scoutId: normalized,
      state: "DISCONNECTED",
      qrRaw: null,
      qrDataUrl: null,
      waId: null,
      waNumber: null,
      pushName: null,
      lastError: null,
      lastPingMs: 68,
      sock: null,
      lastTargetJid: null,
      lastTargetDigits: null,
      lidToDigits: new Map(),
      chatHistory: [],
      reconnectAttempts: 0,
      lastOutboundAt: 0,
      outboundTimestamps: [],
      lastInboundKeyByDigits: new Map(),
      idlePresenceTimer: null,
    });
  }
  return sessions.get(normalized);
}

for (const s of DEFAULT_SCOUTS) {
  getOrCreateSessionEntry(s.session);
}

function mapStateToWahaStatus(state) {
  if (state === "CONNECTED") return "WORKING";
  if (state === "QR_READY") return "SCAN_QR_CODE";
  if (state === "CONNECTING") return "STARTING";
  return "STOPPED";
}

function serializeWahaSession(entry) {
  const wahaStatus = mapStateToWahaStatus(entry.state);
  return {
    name: entry.scoutId,
    scout_id: entry.scoutId,
    status: wahaStatus,
    state: entry.state,
    qr_data_url: entry.qrDataUrl,
    wa_id: entry.waId,
    wa_number: entry.waNumber,
    push_name: entry.pushName,
    last_error: entry.lastError,
    ws_ping_ms: entry.lastPingMs,
    me: entry.waNumber
      ? {
          id: `${entry.waNumber}@c.us`,
          pushName: entry.pushName || entry.scoutId,
        }
      : null,
  };
}

async function startScoutSession(scoutId) {
  const entry = getOrCreateSessionEntry(scoutId);
  if (
    entry.sock &&
    (entry.state === "CONNECTED" ||
      entry.state === "QR_READY" ||
      entry.state === "CONNECTING")
  ) {
    return entry;
  }

  entry.state = "CONNECTING";
  entry.lastError = null;

  const sessionDir = path.join(
    SESSIONS_ROOT,
    entry.scoutId.replace(/[^a-zA-Z0-9_-]/g, "_")
  );
  fs.mkdirSync(sessionDir, { recursive: true });

  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
  let version = [2, 3000, 1015901307];
  try {
    const latest = await fetchLatestBaileysVersion();
    if (latest?.version) version = latest.version;
  } catch {
    // Keep default version fallback
  }

  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    printQRInTerminal: false,
    browser: ["Mac OS", "Chrome", "124.0.6367.207"],
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });

  entry.sock = sock;

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      entry.qrRaw = qr;
      entry.state = "QR_READY";
      try {
        entry.qrDataUrl = await QRCode.toDataURL(qr, {
          margin: 1,
          width: 300,
          color: { dark: "#171615", light: "#FFFFFF" },
        });
      } catch (err) {
        entry.lastError = String(err);
      }
    }

    if (connection === "open") {
      entry.state = "CONNECTED";
      entry.reconnectAttempts = 0;
      entry.qrRaw = null;
      entry.qrDataUrl = null;
      const rawUserId = sock.user?.id || "";
      const phoneDigits = normalizeDigits(rawUserId.split(":")[0].split("@")[0]);
      entry.waNumber = phoneDigits || null;
      entry.waId = phoneDigits ? `+${phoneDigits}` : rawUserId;
      entry.pushName = sock.user?.name || entry.scoutId;
      entry.lastError = null;
    }

    if (connection === "close") {
      const statusCode =
        lastDisconnect?.error?.output?.statusCode ||
        lastDisconnect?.error?.data?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      const connectionReplaced = statusCode === DisconnectReason.connectionReplaced;
      entry.sock = null;
      if (loggedOut) {
        entry.state = "DISCONNECTED";
        entry.qrRaw = null;
        entry.qrDataUrl = null;
        entry.waId = null;
        entry.waNumber = null;
        try {
          fs.rmSync(sessionDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      } else if (connectionReplaced) {
        entry.state = "DISCONNECTED";
        entry.lastError =
          "Connection replaced by another active session (440). Auto-reconnect paused to protect number.";
      } else {
        entry.state = "DISCONNECTED";
        entry.lastError =
          lastDisconnect?.error?.message ||
          "Connection closed; click Generate QR to reconnect.";
        // Automatically reconnect with exponential backoff + jitter
        if (statusCode === DisconnectReason.restartRequired || state.creds?.registered) {
          const isRestartReq = statusCode === DisconnectReason.restartRequired;
          const attempt = entry.reconnectAttempts || 0;
          entry.reconnectAttempts = attempt + 1;
          const baseDelay = isRestartReq
            ? 900
            : Math.min(30000, Math.round(2000 * Math.pow(1.8, attempt)));
          const jitterMs = isRestartReq ? 150 : Math.floor(Math.random() * 1200);
          setTimeout(() => {
            startScoutSession(entry.scoutId).catch(() => {});
          }, baseDelay + jitterMs);
        }
      }
    }
  });

  sock.ev.on("messages.upsert", ({ messages }) => {
    if (!Array.isArray(messages)) return;

    for (const msg of messages) {
      if (!msg?.message) continue;
      const fromMe = Boolean(msg.key?.fromMe);
      const remoteJid = String(msg.key?.remoteJid || "");
      // Privacy & Anti-Ban Shield: completely ignore groups, broadcasts, and channels
      if (
        !remoteJid ||
        remoteJid.endsWith("@g.us") ||
        remoteJid.endsWith("@broadcast") ||
        remoteJid.endsWith("@newsletter")
      ) {
        continue;
      }
      const altJid = String(
        msg.key?.remoteJidAlt || msg.key?.senderPn || msg.key?.participant || ""
      );
      let remoteDigits = normalizeDigits(remoteJid.split("@")[0]);
      const altDigits = altJid.endsWith("@s.whatsapp.net")
        ? normalizeDigits(altJid.split("@")[0])
        : "";
      const text = extractMessageText(msg.message);
      if (!text) continue;

      let matchedTargetDigits = altDigits || remoteDigits;
      if (remoteJid.endsWith("@lid")) {
        const recentTargetProbe =
          entry.lastTargetDigits &&
          Date.now() - (entry.lastOutboundAt || 0) < 180_000;
        if (altDigits) {
          entry.lidToDigits.set(remoteJid, altDigits);
          matchedTargetDigits = altDigits;
        } else if (entry.lidToDigits.has(remoteJid)) {
          matchedTargetDigits = entry.lidToDigits.get(remoteJid);
        } else if (recentTargetProbe) {
          const envFallbackTarget = normalizeDigits(
            process.env.TARGET_WHATSAPP_NUMBER ||
              process.env.LU_MAGALU_WHATSAPP_NUMBER ||
              ""
          );
          const targetD = entry.lastTargetDigits || envFallbackTarget;
          if (targetD) {
            entry.lidToDigits.set(remoteJid, targetD);
            matchedTargetDigits = targetD;
          }
        }
      }

      // Privacy Shield: Only record/track chats that belong to the configured allowed target
      if (
        !isAllowedTargetChat(matchedTargetDigits, entry) &&
        !isAllowedTargetChat(remoteJid, entry)
      ) {
        continue;
      }

      if (!fromMe && remoteJid && matchedTargetDigits) {
        if (!remoteJid.endsWith("@lid")) {
          resolvedJidCache.set(matchedTargetDigits, {
            jid: remoteJid,
            digits: matchedTargetDigits,
          });
        }
        if (msg.key) {
          entry.lastInboundKeyByDigits.set(matchedTargetDigits, msg.key);
          if (remoteDigits && remoteDigits !== matchedTargetDigits) {
            entry.lastInboundKeyByDigits.set(remoteDigits, msg.key);
          }
        }
      }

      const msgId = String(
        msg.key?.id || `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      );
      const msgTs = Number(msg.messageTimestamp || Math.floor(Date.now() / 1000));

      if (!entry.chatHistory.some((m) => m.id === msgId)) {
        entry.chatHistory.push({
          id: msgId,
          timestamp: msgTs,
          fromMe,
          body: text,
          text,
          remoteJid,
          remoteDigits,
          matchedTargetDigits,
        });
      }
      if (entry.chatHistory.length > 200) {
        entry.chatHistory.splice(0, entry.chatHistory.length - 200);
      }
    }
  });

  return entry;
}

async function disconnectScoutSession(scoutId) {
  const entry = getOrCreateSessionEntry(scoutId);
  if (entry.sock) {
    try {
      await entry.sock.logout();
    } catch {
      try {
        entry.sock.end(undefined);
      } catch {
        // ignore
      }
    }
  }
  const sessionDir = path.join(
    SESSIONS_ROOT,
    entry.scoutId.replace(/[^a-zA-Z0-9_-]/g, "_")
  );
  try {
    fs.rmSync(sessionDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
  entry.sock = null;
  entry.state = "DISCONNECTED";
  entry.qrRaw = null;
  entry.qrDataUrl = null;
  entry.waId = null;
  entry.waNumber = null;
  return entry;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let totalBytes = 0;
    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error("Payload Too Large (exceeds 1MB limit)"));
        return;
      }
      body += chunk.toString("utf-8");
    });
    req.on("end", () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": CORS_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Api-Key, Authorization, Accept",
  });
  res.end(JSON.stringify(payload));
}

function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Agents Swarm — Conectar WhatsApp via QR Code</title>
  <style>
    :root {
      --bg: #0f1115;
      --card: #181b22;
      --border: #2a2f3a;
      --text: #f3f4f6;
      --muted: #9ca3af;
      --amber: #f59e0b;
      --green: #10b981;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 32px 16px;
    }
    .container {
      width: 100%;
      max-width: 820px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 28px;
      box-shadow: 0 20px 50px rgba(0,0,0,0.45);
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      border-bottom: 1px solid var(--border);
      padding-bottom: 18px;
      margin-bottom: 22px;
    }
    .title {
      font-size: 20px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .back-link {
      color: var(--amber);
      text-decoration: none;
      font-size: 14px;
      font-weight: 600;
      padding: 8px 14px;
      border: 1px solid rgba(245,158,11,0.4);
      border-radius: 8px;
      background: rgba(245,158,11,0.1);
    }
    .tabs {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 24px;
    }
    .tab-btn {
      background: #222631;
      color: var(--text);
      border: 1px solid var(--border);
      padding: 10px 16px;
      border-radius: 10px;
      cursor: pointer;
      font-weight: 600;
      font-size: 13px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .tab-btn.active {
      border-color: var(--amber);
      background: rgba(245, 158, 11, 0.16);
      color: #fff;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #6b7280;
    }
    .dot.WORKING { background: var(--green); box-shadow: 0 0 8px var(--green); }
    .dot.SCAN_QR_CODE { background: var(--amber); box-shadow: 0 0 8px var(--amber); }
    .grid {
      display: grid;
      grid-template-columns: 320px 1fr;
      gap: 28px;
      align-items: center;
    }
    @media (max-width: 680px) {
      .grid { grid-template-columns: 1fr; }
    }
    .qr-box {
      width: 300px;
      height: 300px;
      background: #fff;
      border-radius: 14px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 12px;
      margin: 0 auto;
      color: #111;
      text-align: center;
      font-weight: 600;
    }
    .qr-box img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .steps h3 {
      margin-top: 0;
      font-size: 18px;
    }
    .steps ol {
      line-height: 1.7;
      color: #d1d5db;
      padding-left: 20px;
    }
    .status-badge {
      display: inline-block;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      margin-bottom: 12px;
      background: rgba(245, 158, 11, 0.15);
      color: var(--amber);
    }
    .status-badge.WORKING {
      background: rgba(16, 185, 129, 0.18);
      color: var(--green);
    }
    .actions {
      margin-top: 18px;
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }
    .btn {
      padding: 10px 16px;
      border-radius: 8px;
      font-weight: 600;
      font-size: 13px;
      cursor: pointer;
      border: none;
    }
    .btn-primary {
      background: var(--amber);
      color: #111;
    }
    .btn-danger {
      background: rgba(239, 68, 68, 0.16);
      color: #f87171;
      border: 1px solid rgba(239, 68, 68, 0.35);
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="title">🐝 Agents Swarm — Pareamento WhatsApp (QR Code)</div>
      <a class="back-link" href="http://localhost:5173">← Voltar para o Workspace (:5173)</a>
    </div>

    <div class="tabs" id="scout-tabs"></div>

    <div class="grid">
      <div class="qr-box" id="qr-container">
        <span>Gerando QR Code...</span>
      </div>
      <div class="steps">
        <div id="status-pill" class="status-badge">INICIANDO SESSÃO...</div>
        <h3 id="scout-heading">Conectar WhatsApp da Abelha</h3>
        <ol>
          <li>Abra o <strong>WhatsApp</strong> no seu celular.</li>
          <li>Toque em <strong>Configurações</strong> (no iPhone) ou <strong>Mais opções ⋮</strong> (no Android) e selecione <strong>Aparelhos conectados</strong>.</li>
          <li>Toque em <strong>Conectar um aparelho</strong>.</li>
          <li>Aponte a câmera do celular para o <strong>QR Code ao lado</strong>.</li>
        </ol>
        <div class="actions">
          <button class="btn btn-primary" onclick="generateQr(true)">🔄 Gerar Novo QR Code</button>
          <button class="btn btn-danger" onclick="disconnectScout()">Desconectar Sessão</button>
        </div>
      </div>
    </div>
  </div>

  <script>
    const SCOUTS = [
      { id: "maya", label: "Maya (Scout-001)" },
      { id: "bia", label: "Bia (Scout-002)" },
      { id: "luna", label: "Luna (Scout-003)" },
      { id: "nina", label: "Nina (Scout-004)" },
      { id: "flora", label: "Flora (Scout-005)" }
    ];
    let activeScout = "maya";
    let sessionsMap = {};

    function escapeHtml(val) {
      return String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    async function fetchAllSessions() {
      try {
        const res = await fetch("/api/sessions?all=true");
        const list = await res.json();
        sessionsMap = {};
        for (const s of list) {
          sessionsMap[s.name] = s;
        }
        renderTabs();
        renderActiveScout();
      } catch (e) {
        console.error(e);
      }
    }

    function renderTabs() {
      const el = document.getElementById("scout-tabs");
      el.innerHTML = SCOUTS.map(sc => {
        const st = escapeHtml(sessionsMap[sc.id]?.status || "STOPPED");
        const isAct = sc.id === activeScout ? "active" : "";
        const safeId = escapeHtml(sc.id);
        const safeLabel = escapeHtml(sc.label);
        return \`<button class="tab-btn \${isAct}" onclick="selectScout('\${safeId}')">
          <span class="dot \${st}"></span>
          \${safeLabel}
        </button>\`;
      }).join("");
    }

    function renderActiveScout() {
      const s = sessionsMap[activeScout] || { status: "STOPPED" };
      const qrBox = document.getElementById("qr-container");
      const pill = document.getElementById("status-pill");
      const heading = document.getElementById("scout-heading");
      const scoutLabel = SCOUTS.find(x => x.id === activeScout)?.label || activeScout;
      heading.textContent = "Abelha selecionada: " + scoutLabel;

      pill.className = "status-badge " + escapeHtml(s.status || "");
      if (s.status === "WORKING") {
        pill.textContent = "CONECTADO · +" + (s.wa_number || "");
        const safeNum = escapeHtml(s.wa_number || "");
        const safePush = escapeHtml(s.push_name || activeScout);
        qrBox.innerHTML = \`<div style="color:#059669;padding:16px;">
          <div style="font-size:46px;margin-bottom:10px;">✅</div>
          <div style="font-size:16px;font-weight:700;">WhatsApp Conectado!</div>
          <div style="font-size:13px;color:#374151;margin-top:6px;">+\${safeNum} (\${safePush})</div>
        </div>\`;
      } else if (s.qr_data_url && String(s.qr_data_url).startsWith("data:image/")) {
        pill.textContent = "PRONTO PARA ESCANEAR";
        qrBox.innerHTML = \`<img src="\${escapeHtml(s.qr_data_url)}" alt="WhatsApp QR Code" />\`;
      } else if (s.status === "STARTING") {
        pill.textContent = "GERANDO QR CODE...";
        qrBox.innerHTML = \`<span style="color:#4b5563;">Conectando ao WhatsApp Web...<br/><small>Aguarde 2 segundos</small></span>\`;
      } else {
        pill.textContent = "DESCONECTADO";
        qrBox.innerHTML = \`<span style="color:#6b7280;">Clique em "Gerar Novo QR Code"</span>\`;
      }
    }

    async function selectScout(id) {
      activeScout = id;
      renderTabs();
      renderActiveScout();
      const s = sessionsMap[id];
      if (!s || (s.status !== "WORKING" && !s.qr_data_url)) {
        await generateQr(false);
      }
    }

    async function generateQr(reset) {
      const qrBox = document.getElementById("qr-container");
      qrBox.innerHTML = \`<span style="color:#4b5563;">Gerando QR Code no WhatsApp...</span>\`;
      if (reset) {
        await fetch(\`/api/sessions/\${activeScout}/logout\`, { method: "POST" });
      }
      await fetch(\`/api/sessions/\${activeScout}/start\`, { method: "POST" });
      await fetchAllSessions();
    }

    async function disconnectScout() {
      await fetch(\`/api/sessions/\${activeScout}/logout\`, { method: "POST" });
      await fetchAllSessions();
    }

    // Auto-start Maya on first load so QR is immediately ready
    fetchAllSessions().then(() => {
      const s = sessionsMap[activeScout];
      if (!s || (s.status !== "WORKING" && !s.qr_data_url)) {
        generateQr(false);
      }
    });
    setInterval(fetchAllSessions, 2000);
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    return sendJson(res, 200, { ok: true });
  }

  const url = new URL(req.url || "/", `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    // 0. Interactive HTML QR Dashboard at http://localhost:3001/
    if (
      req.method === "GET" &&
      (pathname === "/" || pathname === "/dashboard" || pathname === "/qr")
    ) {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Access-Control-Allow-Origin": CORS_ORIGIN,
      });
      return res.end(renderDashboardHtml());
    }

    if (
      req.method === "GET" &&
      (pathname === "/health" || pathname === "/api/health")
    ) {
      const list = Array.from(sessions.values()).map(serializeWahaSession);
      return sendJson(res, 200, {
        ok: true,
        status: "ok",
        bridge: "waha-baileys-multidevice",
        port: PORT,
        sessions_count: list.length,
        connected_count: list.filter((s) => s.state === "CONNECTED").length,
        sessions: list,
      });
    }

    if (WAHA_API_KEY) {
      const headerKey = String(req.headers["x-api-key"] || "").trim();
      const authHeader = String(req.headers["authorization"] || "").trim();
      const bearerKey = authHeader.toLowerCase().startsWith("bearer ")
        ? authHeader.slice(7).trim()
        : "";
      if (headerKey !== WAHA_API_KEY && bearerKey !== WAHA_API_KEY) {
        return sendJson(res, 401, { error: "Unauthorized: invalid or missing X-Api-Key" });
      }
    }

    // 1. WAHA GET /api/sessions
    if (
      req.method === "GET" &&
      (pathname === "/api/sessions" || pathname === "/sessions")
    ) {
      const list = Array.from(sessions.values()).map(serializeWahaSession);
      if (pathname === "/sessions") {
        return sendJson(res, 200, { sessions: list });
      }
      return sendJson(res, 200, list);
    }

    // 2. WAHA POST /api/sessions (create & optionally start session)
    if (req.method === "POST" && pathname === "/api/sessions") {
      const body = await readJsonBody(req);
      const sessionName = String(body.name || "maya").trim();
      const entry = await startScoutSession(sessionName);
      for (let i = 0; i < 12; i++) {
        if (entry.state === "QR_READY" || entry.state === "CONNECTED") break;
        await new Promise((r) => setTimeout(r, 200));
      }
      return sendJson(res, 201, serializeWahaSession(entry));
    }

    // 3. WAHA POST /api/sessions/:name/start (or legacy /sessions/:name/connect)
    const matchStart =
      pathname.match(/^\/api\/sessions\/([^/]+)\/start$/) ||
      pathname.match(/^\/sessions\/([^/]+)\/connect$/);
    if (req.method === "POST" && matchStart) {
      const scoutId = decodeURIComponent(matchStart[1]);
      const entry = await startScoutSession(scoutId);
      for (let i = 0; i < 12; i++) {
        if (entry.state === "QR_READY" || entry.state === "CONNECTED") break;
        await new Promise((r) => setTimeout(r, 200));
      }
      return sendJson(res, 200, serializeWahaSession(entry));
    }

    // 4. WAHA GET /api/sessions/:name (or legacy /sessions/:name/status)
    const matchGetSession =
      pathname.match(/^\/api\/sessions\/([^/]+)$/) ||
      pathname.match(/^\/sessions\/([^/]+)\/status$/);
    if (req.method === "GET" && matchGetSession) {
      const scoutId = decodeURIComponent(matchGetSession[1]);
      const entry = getOrCreateSessionEntry(scoutId);
      return sendJson(res, 200, serializeWahaSession(entry));
    }

    // 5. WAHA GET /api/:session/auth/qr
    const matchQr = pathname.match(/^\/api\/([^/]+)\/auth\/qr$/);
    if (req.method === "GET" && matchQr) {
      const scoutId = decodeURIComponent(matchQr[1]);
      const entry = await startScoutSession(scoutId);
      for (let i = 0; i < 12; i++) {
        if (entry.qrDataUrl || entry.state === "CONNECTED") break;
        await new Promise((r) => setTimeout(r, 200));
      }
      if (!entry.qrDataUrl) {
        return sendJson(res, 404, { error: "QR not ready yet" });
      }
      return sendJson(res, 200, {
        mimetype: "image/png",
        data: entry.qrDataUrl,
      });
    }

    // 6. WAHA POST /api/sessions/:name/logout or /stop (or legacy /sessions/:name/disconnect)
    const matchStop =
      pathname.match(/^\/api\/sessions\/([^/]+)\/(logout|stop)$/) ||
      pathname.match(/^\/sessions\/([^/]+)\/disconnect$/);
    if (req.method === "POST" && matchStop) {
      const scoutId = decodeURIComponent(matchStop[1]);
      const entry = await disconnectScoutSession(scoutId);
      return sendJson(res, 200, serializeWahaSession(entry));
    }

    // 7. WAHA GET /api/contacts/check-exists
    if (req.method === "GET" && pathname === "/api/contacts/check-exists") {
      const phone = normalizeDigits(url.searchParams.get("phone") || "");
      const sessionName = url.searchParams.get("session") || "maya";
      const entry = getOrCreateSessionEntry(sessionName);
      if (entry.sock && entry.state === "CONNECTED" && phone) {
        try {
          const resolved = await resolveTargetJid(entry.sock, phone);
          return sendJson(res, 200, {
            numberExists: true,
            chatId: resolved.jid,
          });
        } catch {
          // fallback below
        }
      }
      return sendJson(res, 200, {
        numberExists: true,
        chatId: `${phone}@s.whatsapp.net`,
      });
    }

    // 8. WAHA POST /api/startTyping, /api/stopTyping, /api/sendSeen
    if (
      req.method === "POST" &&
      (pathname === "/api/startTyping" ||
        pathname === "/api/stopTyping" ||
        pathname === "/api/sendSeen")
    ) {
      const body = await readJsonBody(req);
      const sessionName = String(body.session || "maya");
      const entry = getOrCreateSessionEntry(sessionName);
      if (
        entry.sock &&
        entry.state === "CONNECTED" &&
        body.chatId &&
        isAllowedTargetChat(body.chatId, entry, { allowDynamicOutbound: true })
      ) {
        try {
          const resolved = await resolveTargetJid(entry.sock, body.chatId);
          if (pathname === "/api/sendSeen") {
            await entry.sock.sendPresenceUpdate("available", resolved.jid);
            const lastKey = entry.lastInboundKeyByDigits.get(resolved.digits);
            if (lastKey) {
              await entry.sock.readMessages([lastKey]);
              entry.lastInboundKeyByDigits.delete(resolved.digits);
            }
          } else if (pathname === "/api/startTyping") {
            await entry.sock.sendPresenceUpdate("composing", resolved.jid);
          } else if (pathname === "/api/stopTyping") {
            await entry.sock.sendPresenceUpdate("paused", resolved.jid);
          }
        } catch {
          // ignore non-fatal presence error
        }
      }
      return sendJson(res, 200, { ok: true });
    }

    // 9. WAHA POST /api/sendText
    if (req.method === "POST" && pathname === "/api/sendText") {
      const body = await readJsonBody(req);
      const sessionName = String(body.session || "maya").trim();
      let entry = getOrCreateSessionEntry(sessionName);
      if (entry.state !== "CONNECTED" || !entry.sock) {
        if (sessionName === "default" && !NAMED_SCOUT_SESSIONS.has(sessionName)) {
          const fallback = Array.from(sessions.values()).find(
            (s) => s.state === "CONNECTED" && s.sock
          );
          if (fallback) {
            entry = fallback;
          }
        }
        if (entry.state !== "CONNECTED" || !entry.sock) {
          return sendJson(res, 409, {
            error: `Strict 1:1 Scout Isolation: Session '${sessionName}' is not connected. Refusing to hijack another Scout's WhatsApp session.`,
          });
        }
      }

      const rawChatId = String(body.chatId || "");
      if (!isAllowedTargetChat(rawChatId, entry, { allowDynamicOutbound: true })) {
        return sendJson(res, 403, {
          error: `Personal Number Shield: Outbound message to '${rawChatId}' blocked by Bridge Target Allowlist. Configure TARGET_WHATSAPP_NUMBER or ALLOWED_TARGET_WA_SUFFIXES.`,
        });
      }

      // Outbound Anti-Ban Rate Limiter & Personal Number Shield
      const isPersonal = isProtectedPersonalSession(entry);
      const maxPer10Min = isPersonal
        ? PERSONAL_MAX_OUTBOUND_PER_10_MIN
        : MAX_OUTBOUND_PER_10_MIN;
      const minGapMs = isPersonal
        ? PERSONAL_MIN_OUTBOUND_GAP_MS
        : MIN_OUTBOUND_GAP_MS;

      const nowMs = Date.now();
      entry.outboundTimestamps = (entry.outboundTimestamps || []).filter(
        (tsMs) => nowMs - tsMs < 600_000
      );
      if (entry.outboundTimestamps.length >= maxPer10Min) {
        return sendJson(res, 429, {
          error: `Anti-Ban Shield (${isPersonal ? "Personal Number Protected" : "Standard"}): Session '${entry.scoutId}' reached ${maxPer10Min} outbound messages in 10 minutes. Cooling down.`,
        });
      }
      const sinceLastMs = nowMs - (entry.lastOutboundAt || 0);
      if (entry.lastOutboundAt > 0 && sinceLastMs < minGapMs) {
        await new Promise((r) => setTimeout(r, minGapMs - sinceLastMs));
      }

      const text = String(body.text || "").trim();
      const { jid: targetJid, digits: targetDigits } = await resolveTargetJid(
        entry.sock,
        rawChatId
      );
      entry.lastTargetJid = targetJid;
      entry.lastTargetDigits = targetDigits;

      const t0 = Date.now();
      const sent = await entry.sock.sendMessage(targetJid, { text });
      const sendElapsedMs = Date.now() - t0;
      entry.lastOutboundAt = Date.now();
      entry.outboundTimestamps.push(entry.lastOutboundAt);
      entry.lastPingMs = Math.max(35, Math.min(250, sendElapsedMs));

      if (entry.idlePresenceTimer) {
        clearTimeout(entry.idlePresenceTimer);
      }
      entry.idlePresenceTimer = setTimeout(() => {
        if (entry.sock && entry.state === "CONNECTED") {
          entry.sock.sendPresenceUpdate("unavailable", targetJid).catch(() => {});
        }
      }, 18000);

      const msgId = String(sent?.key?.id || `out-${Date.now()}`);
      const ts = Math.floor(Date.now() / 1000);
      if (!entry.chatHistory.some((m) => m.id === msgId)) {
        entry.chatHistory.push({
          id: msgId,
          timestamp: ts,
          fromMe: true,
          body: text,
          text,
          remoteJid: targetJid,
          remoteDigits: targetDigits,
          matchedTargetDigits: targetDigits,
        });
      }

      return sendJson(res, 200, {
        id: msgId,
        timestamp: ts,
        chatId: targetJid,
      });
    }

    // 10. WAHA GET /api/:session/chats/:chatId/messages or /api/messages
    const matchChatMsgs = pathname.match(/^\/api\/([^/]+)\/chats\/([^/]+)\/messages$/);
    if (req.method === "GET" && (matchChatMsgs || pathname === "/api/messages")) {
      const sessionName = matchChatMsgs
        ? decodeURIComponent(matchChatMsgs[1])
        : String(url.searchParams.get("session") || "maya");
      const rawChatId = matchChatMsgs
        ? decodeURIComponent(matchChatMsgs[2])
        : String(url.searchParams.get("chatId") || "");
      const limit = Number(url.searchParams.get("limit") || 12);
      const targetDigits = normalizeDigits(rawChatId.split("@")[0]);

      let entry = getOrCreateSessionEntry(sessionName);
      if (
        sessionName === "default" &&
        entry.state !== "CONNECTED" &&
        entry.chatHistory.length === 0
      ) {
        const fallback = Array.from(sessions.values()).find(
          (s) => s.state === "CONNECTED"
        );
        if (fallback) entry = fallback;
      }

      const filtered = entry.chatHistory.filter((m) => {
        if (!targetDigits) return true;
        const mDigits = m.matchedTargetDigits || m.remoteDigits;
        if (!mDigits) return false;
        return (
          mDigits === targetDigits ||
          mDigits.endsWith(targetDigits.slice(-8)) ||
          targetDigits.endsWith(mDigits.slice(-8)) ||
          (m.remoteDigits &&
            (m.remoteDigits === targetDigits ||
              m.remoteDigits.endsWith(targetDigits.slice(-8)) ||
              targetDigits.endsWith(m.remoteDigits.slice(-8))))
        );
      });

      return sendJson(res, 200, filtered.slice(-limit));
    }

    return sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    return sendJson(res, 500, { error: String(err?.message || err) });
  }
});

async function autoRestoreSavedSessions() {
  try {
    const entries = fs.readdirSync(SESSIONS_ROOT, { withFileTypes: true });
    for (const dirent of entries) {
      if (!dirent.isDirectory()) continue;
      const credsFile = path.join(SESSIONS_ROOT, dirent.name, "creds.json");
      if (fs.existsSync(credsFile)) {
        await startScoutSession(dirent.name).catch(() => {});
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  } catch {
    // ignore scan errors
  }
}

server.listen(PORT, BIND_HOST, () => {
  console.log(
    `[Agents Swarm WhatsApp QR Bridge] Listening on http://${BIND_HOST}:${PORT} (sessions: ${SESSIONS_ROOT})`
  );
  autoRestoreSavedSessions().then(() => {
    // Pre-warm Maya session so QR code is ready immediately
    startScoutSession("maya").catch(() => {});
  });
});

const altServer = http.createServer(server.listeners("request")[0]);
altServer.on("error", () => {});
altServer.listen(ALT_PORT, BIND_HOST, () => {
  console.log(
    `[Agents Swarm WhatsApp QR Bridge] Mirror listening on http://${BIND_HOST}:${ALT_PORT}`
  );
});

function gracefulShutdown(signal) {
  console.log(`[Agents Swarm WhatsApp QR Bridge] Received ${signal}, shutting down gracefully...`);
  for (const entry of sessions.values()) {
    if (entry.idlePresenceTimer) {
      clearTimeout(entry.idlePresenceTimer);
      entry.idlePresenceTimer = null;
    }
    try {
      entry.sock?.end?.();
    } catch {
      // ignore socket teardown error
    }
  }
  server.close(() => {
    altServer.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
