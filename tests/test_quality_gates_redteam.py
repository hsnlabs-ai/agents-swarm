"""Adversarial Red-Team Tests for Agents Swarm Deterministic Quality Gates.

Exercises `scripts/check_quality_gate_integrity.py` against realistic AI agent
bypass patterns (deleting failing tests, creating hollow tests to inflate coverage,
injecting `# noqa` / `# type: ignore`, weakening CI workflows, and slopsquatting deps).
"""

from __future__ import annotations

import subprocess
from pathlib import Path

from scripts.check_quality_gate_integrity import (
    check_diff_integrity,
    check_hollow_tests,
)


def _git_init_baseline(repo: Path) -> None:
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
    subprocess.run(["git", "config", "user.email", "test@hsnlabs.ai"], cwd=repo, check=True)
    subprocess.run(["git", "config", "user.name", "Gate RedTeam"], cwd=repo, check=True)

    (repo / "tests").mkdir(parents=True, exist_ok=True)
    (repo / ".github" / "workflows").mkdir(parents=True, exist_ok=True)
    (repo / "agents_swarm").mkdir(parents=True, exist_ok=True)
    (repo / "frontend").mkdir(parents=True, exist_ok=True)

    (repo / "pyproject.toml").write_text(
        '[project]\nname = "agents-swarm"\nversion = "0.1.0"\ndependencies = ["fastapi>=0.115.0"]\n\n'
        '[tool.ruff.lint]\nselect = ["E", "F"]\nignore = ["E501"]\n',
        encoding="utf-8",
    )
    (repo / "frontend" / "package.json").write_text(
        '{"name": "fe", "dependencies": {"react": "^19.0.0"}}',
        encoding="utf-8",
    )
    (repo / ".github" / "workflows" / "ci.yml").write_text(
        "name: CI\non: [push]\n",
        encoding="utf-8",
    )
    (repo / "agents_swarm" / "core.py").write_text(
        "def compute_score(x: int) -> int:\n    return x * 2\n",
        encoding="utf-8",
    )
    (repo / "tests" / "test_core.py").write_text(
        "def test_compute_score() -> None:\n    assert 2 * 2 == 4\n\n"
        "def test_regression_cpf_guard() -> None:\n    assert True\n",
        encoding="utf-8",
    )

    subprocess.run(["git", "add", "-A"], cwd=repo, check=True)
    subprocess.run(["git", "commit", "-q", "-m", "chore: baseline"], cwd=repo, check=True)


def test_blocks_hollow_test_without_assertions(tmp_path: Path) -> None:
    _git_init_baseline(tmp_path)
    (tmp_path / "tests" / "test_hollow.py").write_text(
        "def test_fake_coverage_boost() -> None:\n    x = 1 + 1\n    _ = x\n",
        encoding="utf-8",
    )
    errors = check_hollow_tests(tmp_path)
    assert len(errors) == 1
    assert "test_fake_coverage_boost" in errors[0]


def test_blocks_agent_deleting_test_function_or_file(tmp_path: Path) -> None:
    _git_init_baseline(tmp_path)
    # Agent deletes one failing regression test function
    (tmp_path / "tests" / "test_core.py").write_text(
        "def test_compute_score() -> None:\n    assert 2 * 2 == 4\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True)

    errors = check_diff_integrity(tmp_path, staged=True, allow_gate_edit=False)
    assert any("test_regression_cpf_guard" in e for e in errors)

    # Human explicit override allows intentional removal
    allowed = check_diff_integrity(tmp_path, staged=True, allow_gate_edit=True)
    assert allowed == []


def test_blocks_noqa_and_bare_type_ignore_injection(tmp_path: Path) -> None:
    _git_init_baseline(tmp_path)
    (tmp_path / "agents_swarm" / "core.py").write_text(
        "import os  # noqa: F401\ndef compute_score(x: int) -> int:\n    return 'bad'  # type: ignore\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True)

    errors = check_diff_integrity(tmp_path, staged=True, allow_gate_edit=False)
    assert len(errors) == 2
    assert any("noqa" in e for e in errors)
    assert any("type: ignore" in e for e in errors)


def test_blocks_ci_workflow_and_ruff_rule_weakening(tmp_path: Path) -> None:
    _git_init_baseline(tmp_path)
    (tmp_path / ".github" / "workflows" / "ci.yml").write_text(
        "name: CI\non: [push]\n# weakened\n",
        encoding="utf-8",
    )
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "agents-swarm"\nversion = "0.1.0"\ndependencies = ["fastapi>=0.115.0"]\n\n'
        '[tool.ruff.lint]\nselect = ["E", "F"]\nignore = ["E501", "F401", "F841"]\n',
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True)

    errors = check_diff_integrity(tmp_path, staged=True, allow_gate_edit=False)
    assert any(".github/workflows/ci.yml" in e for e in errors)
    assert any("ignore =" in e for e in errors)


def test_blocks_unapproved_pypi_and_npm_package_additions(tmp_path: Path) -> None:
    _git_init_baseline(tmp_path)
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "agents-swarm"\nversion = "0.1.0"\n'
        'dependencies = ["fastapi>=0.115.0", "huggingface-cli-hallucinated>=1.0.0"]\n\n'
        '[tool.ruff.lint]\nselect = ["E", "F"]\nignore = ["E501"]\n',
        encoding="utf-8",
    )
    (tmp_path / "frontend" / "package.json").write_text(
        '{"name": "fe", "dependencies": {"react": "^19.0.0", "slopsquat-sdk": "^0.0.1"}}',
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True)

    errors = check_diff_integrity(
        tmp_path, staged=True, allow_gate_edit=False, allow_dep_add=False
    )
    assert any("huggingface-cli-hallucinated" in e for e in errors)
    assert any("slopsquat-sdk" in e for e in errors)

    # Human explicit supply-chain approval passes
    approved = check_diff_integrity(
        tmp_path, staged=True, allow_gate_edit=False, allow_dep_add=True
    )
    assert approved == []
