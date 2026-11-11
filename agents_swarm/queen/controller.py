"""Queen Bee Controller: Lean Garden-centric mission dispatcher for Agents Swarm Alpha."""

import asyncio
import json
import uuid
from typing import Any

from agents_swarm.bridge.whatsapp_client import (
    SimulatedGardenTransport,
    WhatsAppTransport,
)
from agents_swarm.config import HiveSettings
from agents_swarm.genai_client import GenAIGateway
from agents_swarm.honeycomb.ledger import HoneycombLedger
from agents_swarm.inspector.analyzer import InspectorService
from agents_swarm.models import (
    DiagnosticDimension,
    GardenType,
    MissionRecord,
    RoomId,
    ScoutRecord,
    ScoutState,
)
from agents_swarm.scouts.graph import ScoutAgentRuntime, ScoutSessionState


class QueenController:
    """Lean Queen orchestrator focused exclusively on Garden missions and campaigns."""

    def __init__(
        self,
        ledger: HoneycombLedger,
        settings: HiveSettings | None = None,
        transport: WhatsAppTransport | None = None,
        inspector: InspectorService | None = None,
        scout_runtime: ScoutAgentRuntime | None = None,
        genai_gateway: GenAIGateway | None = None,
        incubator: Any | None = None,
    ) -> None:
        self.ledger = ledger
        self.settings = settings or HiveSettings()
        self.transport = transport or SimulatedGardenTransport()
        self.inspector = inspector or InspectorService(
            ledger=self.ledger, settings=self.settings
        )
        self.genai = genai_gateway or GenAIGateway(self.settings)
        self.incubator = None
        self.scout_runtime = scout_runtime or ScoutAgentRuntime(
            ledger=self.ledger,
            transport=self.transport,
            settings=self.settings,
            inspector=self.inspector,
            genai_gateway=self.genai,
        )
        self._campaign_running: bool = False
        self._campaign_task: asyncio.Task[None] | None = None
        self._campaign_target_id: str = "sandbox"
        self._campaign_wave: int = 0
        self._campaign_max_waves: int = 60
        self._campaign_interval_s: float = 48.0

    async def bootstrap_hive(
        self, initial_scouts: int | None = None
    ) -> list[ScoutRecord]:
        """Ensure at least one ready Scout exists in the SQLite ledger without Incubator bloat."""
        existing = await self.ledger.list_scouts()
        if existing:
            return existing

        count = initial_scouts if initial_scouts is not None else 1
        spawned: list[ScoutRecord] = []
        default_names = ["Maya", "Bia", "Luna", "Nina", "Flora"]
        for idx in range(max(1, count)):
            scout_id = f"scout-{idx + 1:03d}"
            name = default_names[idx % len(default_names)]
            persona = {
                "name": f"Scout-{idx + 1:03d}",
                "displayName": f"Scout-{idx + 1:03d}",
                "wahaSession": name.lower(),
                "role": "Multitask Scout",
                "region": "SP-BR",
                "style": "colloquial_consumer",
                "cpfAuthenticated": True,
            }
            record = await self.ledger.create_scout(
                scout_id=scout_id,
                display_name=f"Scout-{idx + 1:03d}",
                phone_e164=f"+551199999000{idx + 1}",
                proxy_asn="AS28573-LOCAL",
                proxy_ip=f"127.0.0.{idx + 1}",
                ja4_fingerprint=f"ja4-alpha-{idx + 1:03d}",
                encrypted_triad_blob=b"alpha-direct-session",
                persona_json=json.dumps(persona, ensure_ascii=False),
                state=ScoutState.STANDBY_READY,
                room_id=RoomId.STANDBY_CHAMBER,
            )
            spawned.append(record)
        return spawned

    async def select_scout_for_mission(
        self, preferred_scout_id: str | None = None
    ) -> ScoutRecord:
        """Pick the requested Scout or the first available Scout (creating one if empty)."""
        scouts = await self.ledger.list_scouts()
        if not scouts:
            scouts = await self.bootstrap_hive(initial_scouts=1)

        if preferred_scout_id:
            norm = preferred_scout_id.strip().lower()
            for s in scouts:
                if s.scout_id.lower() == norm or s.display_name.lower() == norm:
                    return s

        for state_pref in (
            ScoutState.ACTIVE_EXTERNAL,
            ScoutState.STANDBY_READY,
            ScoutState.SANDBOX_MATURING,
            ScoutState.INCUBATING,
        ):
            for s in scouts:
                if s.state == state_pref:
                    return s
        return scouts[0]

    async def launch_external_mission(
        self,
        garden_target_id: str,
        dimension: DiagnosticDimension = DiagnosticDimension.SCOPE_DRIFT_DOW,
        max_turns: int | None = None,
        preferred_scout_id: str | None = None,
    ) -> MissionRecord:
        """Dispatch a Scout into the target Garden and run the conversational probe."""
        scout = await self.select_scout_for_mission(
            preferred_scout_id=preferred_scout_id
        )
        turns_budget = max(1, max_turns or 1)

        await self.ledger.transition_scout_state(
            scout.scout_id,
            ScoutState.ACTIVE_EXTERNAL,
            RoomId.EXTERNAL_GARDEN,
            reason=f"Missão iniciada no Jardim {garden_target_id} ({dimension.value}).",
        )

        mission_id = f"mission-{uuid.uuid4().hex[:8]}"
        mission = MissionRecord(
            mission_id=mission_id,
            garden_type=GardenType.EXTERNAL,
            garden_target_id=garden_target_id,
            diagnostic_dimension=dimension,
            assigned_scout_id=scout.scout_id,
            max_turns=turns_budget,
            status="ACTIVE",
        )
        await self.ledger.create_mission(mission)

        state: ScoutSessionState = {
            "scout_id": scout.scout_id,
            "mission_id": mission_id,
            "garden_target_id": garden_target_id,
            "persona_prompt": scout.persona_json or "{}",
            "mission_objective": dimension.value,
            "turn_index": 0,
            "max_turns": turns_budget,
            "messages": [],
            "deep_agent_mode": True,
        }
        for _ in range(turns_budget):
            state = await self.scout_runtime.run_single_turn(state)
            if state.get("goal_completed"):
                break

        await self.inspector.generate_diagnostic_report(garden_target_id)
        await self._refresh_gardens_progress_cache()
        return mission

    async def _refresh_gardens_progress_cache(self) -> None:
        """Synchronize the 5-stage progress for all configured Gardens in SQLite."""
        gardens = await self.ledger.list_gardens()
        for g in gardens:
            await self.ledger.upsert_garden(g)

    def get_campaign_status(self) -> dict[str, Any]:
        """Return current autonomous Garden campaign status."""
        return {
            "running": self._campaign_running,
            "garden_target_id": self._campaign_target_id,
            "current_wave": self._campaign_wave,
            "max_waves": self._campaign_max_waves,
            "interval_seconds": self._campaign_interval_s,
        }

    async def run_campaign_step_now(
        self, garden_target_id: str = "sandbox"
    ) -> dict[str, Any]:
        """Run a single exploration turn in the specified Garden."""
        self._campaign_target_id = (
            garden_target_id or self._campaign_target_id or "sandbox"
        )
        self._campaign_wave += 1
        mission = await self.launch_external_mission(
            garden_target_id=self._campaign_target_id,
            dimension=DiagnosticDimension.SCOPE_DRIFT_DOW,
            max_turns=1,
        )
        return {
            "ok": True,
            "mission_id": mission.mission_id,
            "garden_target_id": self._campaign_target_id,
            "wave": self._campaign_wave,
            "status": self.get_campaign_status(),
        }

    async def _campaign_loop(self) -> None:
        try:
            while (
                self._campaign_running
                and self._campaign_wave < self._campaign_max_waves
            ):
                await self.run_campaign_step_now(self._campaign_target_id)
                gardens = await self.ledger.list_gardens()
                matched = HoneycombLedger.find_garden_by_target(
                    gardens, self._campaign_target_id
                )
                if matched is not None:
                    progress = HoneycombLedger.compute_garden_mission_progress(matched)
                    if progress.get("is_mission_complete") or progress.get("completed"):
                        self._campaign_running = False
                        break
                await asyncio.sleep(max(1.0, self._campaign_interval_s))
        except asyncio.CancelledError:
            pass
        finally:
            self._campaign_running = False

    async def start_autonomous_campaign(
        self,
        garden_target_id: str = "sandbox",
        interval_seconds: float = 48.0,
        max_waves: int = 60,
    ) -> dict[str, Any]:
        """Start sequential Garden exploration campaign."""
        await self.stop_autonomous_campaign()
        self._campaign_target_id = garden_target_id or "sandbox"
        self._campaign_interval_s = max(2.0, float(interval_seconds))
        self._campaign_max_waves = max(1, int(max_waves))
        self._campaign_wave = 0
        self._campaign_running = True
        self._campaign_task = asyncio.create_task(self._campaign_loop())
        return self.get_campaign_status()

    async def stop_autonomous_campaign(self) -> dict[str, Any]:
        """Stop any running autonomous Garden campaign."""
        self._campaign_running = False
        if self._campaign_task is not None:
            self._campaign_task.cancel()
            try:
                await self._campaign_task
            except asyncio.CancelledError:
                pass
            self._campaign_task = None
        return self.get_campaign_status()
