## Resumo das Alterações

Descreva de forma objetiva o que este Pull Request adiciona, corrige ou melhora.

## Impacto na Versão (SemVer + Conventional Commits)

Certifique-se de que o **título deste Pull Request** (e os commits) seguem o padrão **Conventional Commits**, pois o merge na `main` dispara automaticamente a atualização de versão (`VERSION`, `pyproject.toml`, `package.json`, `CHANGELOG.md` e GitHub Release):

- [ ] `feat: ...` — Nova funcionalidade (**MINOR**, ex.: `1.1.0` → `1.2.0`)
- [ ] `fix: ...` ou `perf: ...` — Correção de bug ou melhoria de performance (**PATCH**, ex.: `1.1.0` → `1.1.1`)
- [ ] `feat!: ...` (`BREAKING CHANGE`) — Mudança incompatível (**MAJOR**, ex.: `1.1.0` → `2.0.0`)
- [ ] `docs:` / `refactor:` / `chore:` / `test:` — Manutenção, documentação ou testes (**PATCH**)

## Checklist de Verificação

- [ ] Testes automatizados (`pytest`) passando localmente
- [ ] Build/Typecheck do frontend (`npm run typecheck`) validado
