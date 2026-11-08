"""Shared offline fixtures for the Agents Swarm Alpha pytest suite."""

from pathlib import Path

import pytest
import pytest_asyncio

from agents_swarm.bridge.whatsapp_client import SimulatedGardenTransport
from agents_swarm.config import HiveSettings
from agents_swarm.crypto import IdentityVault
from agents_swarm.honeycomb.ledger import HoneycombLedger


@pytest.fixture(autouse=True)
def isolate_test_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Ensure every test runs deterministically offline without leaking workspace .env settings."""
    env_file = tmp_path / ".env.test"
    monkeypatch.setenv("HIVE_ENV_FILE", str(env_file))
    monkeypatch.setenv("HIVE_MASTER_KEY", "test-master-passphrase-for-fernet")
    monkeypatch.setenv("HIVE_API_KEY", "")
    monkeypatch.setenv("AI_PROVIDER", "local_simulation")
    monkeypatch.setenv("LLM_PROVIDER", "")
    monkeypatch.setenv("TRANSPORT_MODE", "SIMULATED")
    monkeypatch.setenv("LLM_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    monkeypatch.setenv("LLM_BASE_URL", "")
    monkeypatch.setenv("OPENAI_BASE_URL", "")
    monkeypatch.setenv("LLM_MODEL", "")
    monkeypatch.setenv("TARGET_WHATSAPP_NUMBER", "")
    monkeypatch.setenv("LU_MAGALU_WHATSAPP_NUMBER", "")
    monkeypatch.setenv("LANGCHAIN_TRACING_V2", "false")
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.setenv("LANGCHAIN_API_KEY", "")


@pytest.fixture
def hive_settings(tmp_path: Path) -> HiveSettings:
    """Return deterministic offline HiveSettings backed by a temporary SQLite path."""
    db_file = tmp_path / "test_honeycomb.sqlite3"
    env_file = tmp_path / ".env.test"
    return HiveSettings(
        _env_file=str(env_file),
        hive_env_file=str(env_file),
        hive_master_key="test-master-passphrase-for-fernet",
        honeycomb_db_path=str(db_file),
        ai_provider="local_simulation",
        transport_mode="SIMULATED",
        target_whatsapp_number="",
        lu_magalu_whatsapp_number="",
        llm_api_key="",
        gemini_api_key="",
        llm_base_url="",
        target_active_scouts=3,
        min_active_scouts=1,
        max_active_scouts=8,
    )


@pytest.fixture
def identity_vault(hive_settings: HiveSettings) -> IdentityVault:
    """Return an IdentityVault initialized with the test passphrase."""
    return IdentityVault(hive_settings.hive_master_key)


@pytest_asyncio.fixture
async def temp_honeycomb_ledger(hive_settings: HiveSettings) -> HoneycombLedger:
    """Return an initialized HoneycombLedger in a temporary directory."""
    ledger = HoneycombLedger(db_path=hive_settings.honeycomb_db_path)
    await ledger.initialize()
    await ledger.upsert_hive_config(
        target_active_scouts=hive_settings.target_active_scouts
    )
    return ledger


@pytest.fixture
def simulated_transport() -> SimulatedGardenTransport:
    """Return a deterministic offline SimulatedGardenTransport."""
    return SimulatedGardenTransport()


@pytest.fixture
def queen_and_services(
    temp_honeycomb_ledger: HoneycombLedger,
    simulated_transport: SimulatedGardenTransport,
    hive_settings: HiveSettings,
):
    """Return (QueenController, HoneycombLedger, None, ScoutAgentRuntime) for protocol tests."""
    from agents_swarm.queen.controller import QueenController
    from agents_swarm.scouts.graph import ScoutAgentRuntime

    scout_runtime = ScoutAgentRuntime(
        ledger=temp_honeycomb_ledger,
        transport=simulated_transport,
        settings=hive_settings,
        sleep_scale=0.0,
    )
    queen = QueenController(
        ledger=temp_honeycomb_ledger,
        settings=hive_settings,
        scout_runtime=scout_runtime,
    )
    return queen, temp_honeycomb_ledger, None, scout_runtime
