# Alpha setup and onboarding

Use **Settings** to configure the shared model and WhatsApp bridge. A **Garden** stores the target and the investigation objective. The [macOS operations guide](docs/MACOS_24x7_OPERATIONS_GUIDE.md) covers installation and recovery. The [pre-production plan](docs/PLANO_DE_MELHORIAS_EM_PRODUCAO.md) defines the controls required before the first live probe.

## 1. Start with an isolated environment

Install the dependencies and build the frontend using the [README quickstart](README.md#quickstart-and-verification). For development, `./scripts/start_dev.sh` serves the UI on `:5174` and the API on `:8091`. It isolates the SQLite file and can share the host bridge and vault configuration. Use a dedicated configuration and simulated transport for controlled rehearsals. For Stable, reserve ports `3000`, `3001`, `5173` and `8090` on the target macOS host before installation. [Development launcher](scripts/start_dev.sh), [macOS installer](scripts/setup_mac_architecture.sh).

## 2. Verify the system and settings

Open **Diagnostics** and check SQLite, credentials, Docker, Langfuse and the bridge individually. An overall healthy result can coexist with an unavailable bridge or a missing provider credential. Open **Settings** at `/settings/onboarding` to review the model and bridge. The backend reads process and env-file settings, then restores selected settings from SQLite. Compare the effective provider, bridge and target with the intended environment after a restart. [Diagnostics](agents_swarm/preflight.py), [settings and startup](agents_swarm/server/app.py).

## 3. Pair a dedicated Scout session

In **Settings**, use the WhatsApp QR fleet to request the QR for the dedicated Scout. Scan it in **WhatsApp → Linked Devices** and check that the same session is connected in the bridge and in the Scout status. Treat QR images, account identifiers and credentials as private. The bridge attempts to restore saved sessions on startup. A connected session only establishes the sender channel. [Scout setup UI](frontend/src/components/HiveSettingsView.tsx), [bridge](whatsapp_bridge/server.mjs).

## 4. Set up a test Garden

Use **New Garden** to set the controlled target and objective. Check the Garden ID, target, Scout and sender session separately. A default Garden such as `sandbox` can resolve to a configured WhatsApp destination in live mode. Keep campaign auto-start disabled during rehearsals and follow the containment checks before using **Test Target Handshake**. Creating a Garden may start a campaign if auto-start is enabled. [Garden and campaign routes](agents_swarm/server/app.py), [target resolution](agents_swarm/bridge/whatsapp_client.py).

## 5. Setup API reference

| Route | Purpose |
| --- | --- |
| `GET /api/v1/system/preflight` | System dependency checks. |
| `GET /api/onboarding/status` | Effective transport, Scout readiness and session summary. |
| `GET /api/settings` and `POST /api/settings` | Read or update runtime settings. |
| `POST /api/settings/test-connection` | Check provider connectivity using the requested configuration. |
| `POST /api/onboarding/whatsapp/{scout_id}/connect` | Start or reuse the Scout's QR session. |
| `GET /api/onboarding/whatsapp/{scout_id}/status` | Read the session state and reconcile the Scout. |
| `GET /api/gardens` and `POST /api/gardens` | List or create Gardens. |
| `POST /api/gardens/{garden_id}/stage-probe` | Run a probe. With a live transport this can send a message. |

With `HIVE_API_KEY` configured, authenticated HTTP clients supply `X-Hive-API-Key` for protected routes. The Alpha code also exposes `POST /api/hive/reset-zero`, a destructive reset intended for isolated data. [FastAPI route definitions](agents_swarm/server/app.py), [pre-production controls](docs/PLANO_DE_MELHORIAS_EM_PRODUCAO.md).
