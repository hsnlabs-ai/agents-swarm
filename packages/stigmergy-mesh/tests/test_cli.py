"""CLI tests for stigmergy-mesh inspect, explain, and reset subcommands."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from stigmergy_mesh import RouteHealthPolicy, StigmergyMesh
from stigmergy_mesh.cli import main


def test_cli_inspect_explain_and_reset(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Verify inspect (table and JSON), explain, and reset subcommands against SQLite WAL."""
    db_file = tmp_path / "cli_test.db"
    mesh = StigmergyMesh(db_file, namespace="prod")
    mesh.select(["provider_fast", "provider_backup"], origin_id="u1", deterministic_seed=0.5)
    mesh.backend.record_outcome(
        "prod",
        "provider_fast",
        RouteHealthPolicy(),
        outcome_score=-1.0,
        origin_id="u1",
        pattern_preview="HTTP <NUM> error",
    )
    mesh.close()

    # 1. inspect table output
    rc_table = main(["inspect", "--db", str(db_file), "--namespace", "prod"])
    assert rc_table == 0
    out_table = capsys.readouterr().out
    assert "provider_fast" in out_table
    assert "route_health" in out_table

    # 2. inspect JSON output
    rc_json = main(["inspect", "--db", str(db_file), "--namespace", "prod", "--json"])
    assert rc_json == 0
    out_json = capsys.readouterr().out
    parsed = json.loads(out_json)
    assert isinstance(parsed, list)
    assert len(parsed) == 1
    assert parsed[0]["route_key"] == "provider_fast"
    assert parsed[0]["pattern_preview"] == "HTTP <NUM> error"

    # 3. explain existing trail
    rc_explain = main(
        [
            "explain",
            "provider_fast",
            "--db",
            str(db_file),
            "--namespace",
            "prod",
            "--channel",
            "route_health",
        ]
    )
    assert rc_explain == 0
    out_explain = capsys.readouterr().out
    assert "DecisionTrace Breakdown" in out_explain
    assert "HTTP <NUM> error" in out_explain

    # 4. explain missing trail returns 1
    rc_missing = main(
        [
            "explain",
            "non_existent_route",
            "--db",
            str(db_file),
            "--namespace",
            "prod",
        ]
    )
    assert rc_missing == 1
    _ = capsys.readouterr()

    # 5. reset trails
    rc_reset = main(
        [
            "reset",
            "--db",
            str(db_file),
            "--namespace",
            "prod",
            "--channel",
            "route_health",
        ]
    )
    assert rc_reset == 0
    out_reset = capsys.readouterr().out
    assert "Cleared 1 trail record(s)" in out_reset

    # 6. inspect after reset shows empty message
    rc_empty = main(["inspect", "--db", str(db_file), "--namespace", "prod"])
    assert rc_empty == 0
    out_empty = capsys.readouterr().out
    assert "No active trails found" in out_empty
