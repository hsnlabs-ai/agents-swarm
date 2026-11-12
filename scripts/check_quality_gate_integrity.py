#!/usr/bin/env python3
"""Deterministic Anti-Cheat & Supply-Chain Guardrail for Agents Swarm Quality Gates.

Prevents autonomous coding agents from bypassing Quality Gates by:
1. Deleting test files or removing `test_*` functions without `HIVE_ALLOW_GATE_EDIT=1`.
2. Creating hollow test functions (no `assert` or `pytest.raises` statements).
3. Injecting `# noqa`, `# ruff: noqa`, or unapproved `# type: ignore` directives in diffs.
4. Weakening `.github/workflows/*`, `.githooks/*`, or `[tool.ruff]` / `[tool.mypy]` rules.
5. Adding unreviewed packages in `pyproject.toml`, `frontend/package.json`, or `whatsapp_bridge/package.json`
   inside Pull Requests or commits unless `HIVE_ALLOW_DEP_ADD=1` (or `HIVE_ALLOW_GATE_EDIT=1`) is set.
"""

from __future__ import annotations

import argparse
import ast
import json
import os
import re
import subprocess
import sys
from pathlib import Path

PROTECTED_GATE_PATHS = (
    ".github/workflows/",
    ".githooks/",
    "scripts/check_quality_gate_integrity.py",
)

MANIFEST_PATHS = (
    "pyproject.toml",
    "frontend/package.json",
    "whatsapp_bridge/package.json",
)

SUPPRESSION_RE = re.compile(
    r"#\s*(?:ruff:\s*noqa|noqa\b|type:\s*ignore(?!\[))",
    re.IGNORECASE,
)


def _git(repo_root: Path, *args: str) -> str:
    clean_env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    res = subprocess.run(
        ["git", "-C", str(repo_root), *args],
        capture_output=True,
        text=True,
        check=False,
        env=clean_env,
    )
    if res.returncode != 0:
        return ""
    return res.stdout


def check_hollow_tests(repo_root: Path) -> list[str]:
    """Ensure every test_* function in tests/ contains real assertions or helper assertion calls."""
    errors: list[str] = []
    tests_dir = repo_root / "tests"
    if not tests_dir.is_dir():
        return ["Diretório tests/ ausente!"]

    for py_file in sorted(tests_dir.rglob("test_*.py")):
        source = py_file.read_text(encoding="utf-8")
        try:
            tree = ast.parse(source, filename=str(py_file))
        except SyntaxError as exc:
            errors.append(f"Erro de sintaxe em {py_file.relative_to(repo_root)}: {exc}")
            continue

        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith("test_"):
                has_verification = False
                for child in ast.walk(node):
                    if isinstance(child, ast.Assert):
                        has_verification = True
                        break
                    if isinstance(child, ast.Call):
                        func_str = ast.unparse(child.func) if hasattr(ast, "unparse") else ""
                        if any(
                            tok in func_str
                            for tok in ("pytest.raises", "pytest.fail", "pytest.skip", "assert")
                        ):
                            has_verification = True
                            break
                if not has_verification:
                    rel = py_file.relative_to(repo_root)
                    errors.append(
                        f"Teste vazio detectado sem assert/raises: {rel}::{node.name} (linha {node.lineno})"
                    )
    return errors


def _extract_pyproject_deps(raw_toml: str) -> set[str]:
    import tomllib

    try:
        data = tomllib.loads(raw_toml)
    except Exception:
        return set()
    proj = data.get("project", {})
    deps = set()
    for item in proj.get("dependencies", []):
        pkg = re.split(r"[<>=!~\s\[]", str(item).strip(), maxsplit=1)[0].lower()
        if pkg:
            deps.add(pkg)
    for extra_items in (proj.get("optional-dependencies") or {}).values():
        for item in extra_items:
            pkg = re.split(r"[<>=!~\s\[]", str(item).strip(), maxsplit=1)[0].lower()
            if pkg:
                deps.add(pkg)
    return deps


def _extract_package_json_deps(raw_json: str) -> set[str]:
    try:
        data = json.loads(raw_json)
    except Exception:
        return set()
    deps: set[str] = set()
    for section in ("dependencies", "devDependencies", "optionalDependencies"):
        for pkg in (data.get(section) or {}):
            deps.add(str(pkg).strip())
    return deps


def check_diff_integrity(
    repo_root: Path,
    base_ref: str | None = None,
    staged: bool = False,
    allow_gate_edit: bool = False,
    allow_dep_add: bool = False,
) -> list[str]:
    """Inspect git diff for deleted tests, added suppressions, gate tampering, or unapproved deps."""
    errors: list[str] = []

    if staged:
        diff_args = ["diff", "--cached"]
        base_revision = "HEAD"
    elif base_ref:
        diff_args = ["diff", f"{base_ref}...HEAD"]
        base_revision = base_ref
    else:
        return errors

    name_status = _git(repo_root, *diff_args, "--name-status")
    if not name_status.strip():
        return errors

    for line in name_status.splitlines():
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        status = parts[0].strip()
        filepath = parts[-1].strip()

        # 1. Deleted test files
        if status.startswith("D") and filepath.startswith("tests/") and filepath.endswith(".py"):
            if not allow_gate_edit:
                errors.append(
                    f"Remoção de arquivo de teste bloqueada ({filepath}). Defina HIVE_ALLOW_GATE_EDIT=1 para autorizar."
                )

        # 2. Tampering with CI workflows, githooks, or this script
        if any(filepath.startswith(p) or filepath == p for p in PROTECTED_GATE_PATHS):
            if not allow_gate_edit:
                errors.append(
                    f"Alteração em infraestrutura de Quality Gate bloqueada ({filepath}). "
                    "Revisão humana exigida (HIVE_ALLOW_GATE_EDIT=1)."
                )

        # 3. Supply-chain: new packages added to manifests
        if filepath in MANIFEST_PATHS and not (allow_gate_edit or allow_dep_add):
            old_content = _git(repo_root, "show", f"{base_revision}:{filepath}")
            new_content = (
                _git(repo_root, "show", f":{filepath}")
                if staged
                else (repo_root / filepath).read_text(encoding="utf-8")
                if (repo_root / filepath).is_file()
                else ""
            )
            if old_content and new_content:
                if filepath == "pyproject.toml":
                    old_deps = _extract_pyproject_deps(old_content)
                    new_deps = _extract_pyproject_deps(new_content)
                else:
                    old_deps = _extract_package_json_deps(old_content)
                    new_deps = _extract_package_json_deps(new_content)
                added_deps = sorted(new_deps - old_deps)
                if added_deps:
                    errors.append(
                        f"Novos pacotes adicionados em {filepath} exigem aprovação humana explícita "
                        f"contra ataques de supply-chain/slopsquatting: {', '.join(added_deps)} "
                        "(use HIVE_ALLOW_DEP_ADD=1 após revisar o pacote)."
                    )

    # 4. Check unified diff for added suppressions (# noqa / bare # type: ignore) and deleted test_* defs
    patch_text = _git(repo_root, *diff_args, "-U0")
    current_file = ""
    removed_tests_by_file: dict[str, set[str]] = {}
    added_tests_by_file: dict[str, set[str]] = {}

    for raw_line in patch_text.splitlines():
        if raw_line.startswith("+++ b/"):
            current_file = raw_line[6:].strip()
            continue
        if raw_line.startswith("--- a/"):
            continue
        if raw_line.startswith("+") and not raw_line.startswith("+++"):
            added_code = raw_line[1:]
            if current_file.endswith(".py") and current_file != "scripts/check_quality_gate_integrity.py":
                if SUPPRESSION_RE.search(added_code) and not allow_gate_edit:
                    errors.append(
                        f"Supressão de linter/tipagem proibida adicionada em {current_file}: `{added_code.strip()}`"
                    )
            if current_file.startswith("tests/") and current_file.endswith(".py"):
                m_add = re.match(r"^\s*(?:async\s+)?def\s+(test_[a-zA-Z0-9_]+)\s*\(", added_code)
                if m_add:
                    added_tests_by_file.setdefault(current_file, set()).add(m_add.group(1))
            if current_file == "pyproject.toml" and not allow_gate_edit:
                if re.match(r"^\s*ignore\s*=", added_code):
                    errors.append(
                        "Enfraquecimento de regras `ignore = [...]` no pyproject.toml bloqueado sem HIVE_ALLOW_GATE_EDIT=1."
                    )
        elif raw_line.startswith("-") and not raw_line.startswith("---"):
            removed_code = raw_line[1:]
            if current_file.startswith("tests/") and current_file.endswith(".py"):
                m_rem = re.match(r"^\s*(?:async\s+)?def\s+(test_[a-zA-Z0-9_]+)\s*\(", removed_code)
                if m_rem:
                    removed_tests_by_file.setdefault(current_file, set()).add(m_rem.group(1))

    if not allow_gate_edit:
        for tfile, rem_names in removed_tests_by_file.items():
            truly_deleted = sorted(rem_names - added_tests_by_file.get(tfile, set()))
            if truly_deleted:
                errors.append(
                    f"Remoção de funções de teste bloqueada em {tfile}: {', '.join(truly_deleted)} "
                    "(defina HIVE_ALLOW_GATE_EDIT=1 se a remoção for intencional)."
                )

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Agents Swarm Quality Gate Anti-Cheat Verifier")
    parser.add_argument("--repo-root", default=".", help="Path to repository root")
    parser.add_argument("--base-ref", default="", help="Base git ref for PR diff comparison (e.g. origin/main)")
    parser.add_argument("--staged", action="store_true", help="Inspect staged git index (--cached)")
    args = parser.parse_args(argv)

    repo_root = Path(args.repo_root).resolve()
    allow_gate = os.environ.get("HIVE_ALLOW_GATE_EDIT", "0") == "1"
    allow_dep = os.environ.get("HIVE_ALLOW_DEP_ADD", "0") == "1"

    all_errors: list[str] = []
    all_errors.extend(check_hollow_tests(repo_root))
    all_errors.extend(
        check_diff_integrity(
            repo_root,
            base_ref=args.base_ref.strip() or None,
            staged=args.staged,
            allow_gate_edit=allow_gate,
            allow_dep_add=allow_dep,
        )
    )

    if all_errors:
        print("❌ [Anti-Cheat Gate] Violação detectada nos Quality Gates:", file=sys.stderr)
        for err in all_errors:
            print(f"  • {err}", file=sys.stderr)
        return 1

    print("✅ [Anti-Cheat Gate] Integridade dos testes, regras de lint e dependências verificada.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
