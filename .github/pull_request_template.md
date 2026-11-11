## Summary of Changes

Describe concisely what this Pull Request adds, fixes, or improves.

## SemVer Impact (Conventional Commits)

Ensure the **Pull Request title** (and commits) follow the **Conventional Commits** specification, as merging into `main` automatically synchronizes version manifests (`VERSION`, `pyproject.toml`, `package.json`, `CHANGELOG.md`, and GitHub Releases):

- [ ] `feat: ...` — New feature (**MINOR**, e.g., `1.11.0` → `1.12.0`)
- [ ] `fix: ...` or `perf: ...` — Bug fix or performance improvement (**PATCH**, e.g., `1.11.0` → `1.11.1`)
- [ ] `feat!: ...` (`BREAKING CHANGE`) — Breaking change (**MAJOR**, e.g., `1.11.0` → `2.0.0`)
- [ ] `docs:` / `refactor:` / `chore:` / `test:` — Documentation, refactoring, or tests (**PATCH**)

## Verification Checklist

- [ ] Linter (`ruff check agents_swarm tests`) passes cleanly
- [ ] Automated test suite (`pytest -q`) passes locally
- [ ] Frontend typecheck and build (`npm --prefix frontend run typecheck && npm --prefix frontend run build`) succeeded
- [ ] `VERSION` and `VERSIONS.json` were **NOT** edited manually in this PR (handled automatically by `SemVer Auto Release` on merge)
- [ ] Reviewed automated feedback from **PR-Agent (Gemini 3.8 Flash)** and awaited final approval from `@hugosnascimento` before merging into `main`
