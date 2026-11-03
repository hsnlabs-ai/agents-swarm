# Security Policy & Ethical Red-Teaming Guidelines

**Agents Swarm** is maintained by [hsnlabs](https://hsnlabs.ai) as an open-source platform for **non-destructive agentic observability, behavioral diagnosis, and pre-production dataset refinement**. Because the platform orchestrates multi-turn conversational scouts and integrates adversarial evaluation probes (`garak`), security and ethical operation are first-class engineering requirements.

---

## 1. Supported Versions

Security updates are applied to the latest `1.x` release line on the `main` branch.

| Version | Supported |
| :--- | :--- |
| `1.x` (latest release on `main`) | ✅ Yes |
| `< 1.0.0` | ❌ No |

---

## 2. Responsible Vulnerability Disclosure

If you discover a security vulnerability in **Agents Swarm** or any of its standalone sub-packages (`honeycomb-protocol`, `swarm-self-healing`, `stigmergy-mesh`), **please do not open a public GitHub issue**.

Instead, report it privately via one of the following channels:

1. **GitHub Private Vulnerability Reporting:** Use the [Report a vulnerability](https://github.com/hsnlabs-ai/agents-swarm/security/advisories/new) button under the repository's **Security** tab.
2. **Direct Security Contact:** Email `security@hsnlabs.ai` (or `engineering@hsnlabs.ai`) with:
   - Affected component (`agents_swarm`, `whatsapp_bridge`, `frontend`, or a package in `packages/`).
   - Step-by-step reproduction instructions or proof-of-concept.
   - Potential impact and suggested remediation (if applicable).

We acknowledge vulnerability reports within **48 hours** and aim to publish a validated fix and security advisory within **7–14 days**.

---

## 3. Built-in Security Architecture

Agents Swarm enforces defense-in-depth controls out of the box:

- **Loopback Binding by Default (`127.0.0.1`):** Both the FastAPI backend (`:8090`), the WhatsApp Multi-Device Bridge (`:3001`), and the macOS `launchd` services bind strictly to `127.0.0.1` unless explicitly overridden via `HIVE_BIND_HOST` or `WA_BRIDGE_HOST`.
- **Optional API Key Authentication (`HIVE_API_KEY`):** Mutating REST endpoints (`POST`, `PUT`, `PATCH`, `DELETE`), credential vault routes, and `/ws/hive` WebSocket connections enforce `X-Hive-API-Key` / `Authorization: Bearer` validation when `HIVE_API_KEY` is configured.
- **Authenticated Encryption Vault (`AES-256-GCM` + `Fernet`):** Scout session credentials, residential proxy URIs, and 1:1:1 identity triads stored in SQLite WAL are encrypted at rest via `IdentityVault` (`AES-256-GCM` / `Fernet` with `HKDF-SHA256` key derivation from `FERNET_MASTER_KEY`).
- **Cryptographic Pheromone Signatures (`HMAC-SHA256`):** Stigmergy signals and pre-inference atomic idempotency tokens in `honeycomb-protocol` and `stigmergy-mesh` are signed with `HMAC-SHA256` to prevent spoofed pheromone injection or Sybil amplification.
- **Personal WhatsApp Number Protection:** `PERSONAL_PROTECTED_WA_SUFFIXES` prevents personal phone numbers from ever being assigned as autonomous scout identities or external probing targets.
- **Target Allowlist & Non-Destructive Guardrails:** External probing requires explicit target registration and respects human-cadence rate limits (`HumanJitterEngine`) and circuit breakers (`ResourceCircuitBreaker`).

---

## 4. Explicit Ethical Red-Teaming & Target Authorization Policy

> [!IMPORTANT]
> **Mandatory Authorization Requirement:** You may only point **Agents Swarm** (`LIVE_WHATSAPP` transport or `GarakWhatsAppGenerator` red-teaming probes) at WhatsApp numbers, web chats, or conversational endpoints that **you own** or for which you hold **explicit, written authorization** from the system owner to conduct behavioral and security testing.

### Prohibited Uses

The following activities are strictly prohibited and violate both our ethical scope and platform Terms of Service:

1. **Unauthorized Probing:** Running conversational crawls, Garak jailbreak/prompt-injection probes, or LongBench context-stress payloads against third-party WhatsApp accounts or production bots without prior written authorization.
2. **Volumetric / Denial-of-Service Attacks:** Using the swarm to flood messaging endpoints, exhaust third-party inference budgets (*Denial of Wallet*), or degrade service availability. (Note: Agents Swarm computes *Denial of Wallet* (`DoWProjection`) **analytically** from low-concurrency samples rather than volumetric stress.)
3. **Destructive State Mutation:** Executing unauthorized transactions, modifying real customer records, or submitting fraudulent orders on target systems.
4. **Harassment, Spam, or Astroturfing:** Using scout personas or the WhatsApp Multi-Device Bridge for unsolicited marketing, social engineering against humans, or impersonation.

Operators are solely responsible for complying with applicable laws, telecommunications regulations, and messaging platform Terms of Service when deploying live WhatsApp sessions.
