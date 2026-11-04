# Changelog

All notable changes to **Agents Swarm Alpha** (2.x Production Lineage) are documented in this file.
For the archived `1.x` experimental lineage (preserved on the `playground` branch as `v1.19.0-playground.1+`), see [docs/CHANGELOG_1.X_ARCHIVE.md](docs/CHANGELOG_1.X_ARCHIVE.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning (SemVer)](https://semver.org/spec/v2.0.0.html)
combined with [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

## [2.0.0-alpha.1] - 2026-11-04

### Added (`feat!`)
- `feat!(alpha)`: Launch **Agents Swarm Alpha (`2.0.0-alpha.1`)** streamlined production core (`P0` + `P1`) isolated from **Agents Swarm Playground (`1.19.0-playground.1`)**:
  - Separate branches (`main` for Alpha, `playground` for Playground) and SemVer pre-release channels (`-alpha.N` and `-playground.N`).
  - Separate SQLite WAL databases (`~/.agents-swarm/data/honeycomb.sqlite3` for Alpha and `~/.agents-swarm-playground/data/honeycomb.sqlite3` for Playground) while sharing the single active Baileys WhatsApp bridge on `:3001`.
  - Disable unsolicited background waves on boot (`auto_start_campaign_on_boot=False`), background 342-bot Marketplace homologation queue (`enable_marketplace_homologation=False`), artificial CPF gating on connected WhatsApp scouts, and simulated P2P sandbox warmup ticks (`enable_sandbox_p2p_warmup=False`).
  - Dual native macOS apps and custom icons (`/Applications/Agents Swarm Alpha.app` on `:5173`/`:8090` with Royal Blue/Emerald `ALPHA` icon, and `/Applications/Agents Swarm Playground.app` on `:5174`/`:8091` with Purple/Amber `PLAY` icon).
