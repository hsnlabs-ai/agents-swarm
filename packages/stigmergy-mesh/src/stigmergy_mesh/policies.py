"""Declarative policy configurations and biological regulation presets."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class TrailPolicy:
    """Configuration governing pheromone decay, quorum thresholds, and MAX-MIN bounds."""

    channel: str = "default"
    half_life_seconds: float = 120.0
    alarm_half_life_seconds: float = 60.0
    footprint_half_life_seconds: float = 3.0
    min_floor: float = 0.05
    max_ceiling: float = 10.0
    initial_attract: float = 1.0
    reinforce_delta: float = 1.0
    alarm_delta: float = 2.0
    cross_inhibition_factor: float = 0.5
    footprint_step: float = 0.5
    footprint_weight: float = 0.3
    quorum_origins_k: int = 3
    hill_exponent_n: float = 2.0
    antigen_quarantine_threshold: float = 1.5
    max_antigen_keys: int = 2048
    selection_temperature: float = 0.0

    def __post_init__(self) -> None:
        if self.half_life_seconds <= 0.0:
            raise ValueError("half_life_seconds must be > 0")
        if self.alarm_half_life_seconds <= 0.0:
            raise ValueError("alarm_half_life_seconds must be > 0")
        if self.footprint_half_life_seconds <= 0.0:
            raise ValueError("footprint_half_life_seconds must be > 0")
        if self.min_floor <= 0.0:
            raise ValueError("min_floor (tau_min) must be > 0")
        if self.max_ceiling <= self.min_floor:
            raise ValueError("max_ceiling (tau_max) must be > min_floor")
        if self.quorum_origins_k < 1:
            raise ValueError("quorum_origins_k must be >= 1")
        if self.hill_exponent_n < 1.0:
            raise ValueError("hill_exponent_n must be >= 1.0")
        if self.max_antigen_keys < 1:
            raise ValueError("max_antigen_keys must be >= 1")


def RouteHealthPolicy(channel: str = "route_health", **overrides: Any) -> TrailPolicy:
    """Preset for tool and provider selection with fast footprint decay and canary floor."""
    params: dict[str, Any] = {
        "channel": channel,
        "half_life_seconds": 120.0,
        "alarm_half_life_seconds": 60.0,
        "footprint_half_life_seconds": 3.0,
        "min_floor": 0.05,
        "max_ceiling": 10.0,
        "initial_attract": 1.0,
        "reinforce_delta": 1.0,
        "alarm_delta": 2.0,
        "cross_inhibition_factor": 0.5,
        "footprint_step": 0.5,
        "footprint_weight": 0.3,
        "quorum_origins_k": 3,
        "hill_exponent_n": 2.0,
        "antigen_quarantine_threshold": 1.5,
    }
    params.update(overrides)
    return TrailPolicy(**params)


def AdaptiveStrategyPolicy(
    channel: str = "strategy",
    half_life_seconds: float = 1800.0,
    **overrides: Any,
) -> TrailPolicy:
    """Preset for longer-horizon workflow or prompt strategy selection."""
    params: dict[str, Any] = {
        "channel": channel,
        "half_life_seconds": half_life_seconds,
        "alarm_half_life_seconds": 600.0,
        "footprint_half_life_seconds": 5.0,
        "min_floor": 0.05,
        "max_ceiling": 10.0,
        "initial_attract": 1.0,
        "reinforce_delta": 1.0,
        "alarm_delta": 1.5,
        "cross_inhibition_factor": 0.5,
        "footprint_step": 0.25,
        "footprint_weight": 0.2,
        "quorum_origins_k": 3,
        "hill_exponent_n": 2.0,
        "antigen_quarantine_threshold": 2.0,
    }
    params.update(overrides)
    return TrailPolicy(**params)


def SecurityAntigenPolicy(
    channel: str = "antigen",
    quorum_origins_k: int = 3,
    **overrides: Any,
) -> TrailPolicy:
    """Preset for exception and security predicate isolation using structural antigen hashing."""
    params: dict[str, Any] = {
        "channel": channel,
        "half_life_seconds": 300.0,
        "alarm_half_life_seconds": 300.0,
        "footprint_half_life_seconds": 1.0,
        "min_floor": 0.05,
        "max_ceiling": 10.0,
        "initial_attract": 1.0,
        "reinforce_delta": 0.5,
        "alarm_delta": 2.5,
        "cross_inhibition_factor": 0.25,
        "footprint_step": 0.1,
        "footprint_weight": 0.1,
        "quorum_origins_k": quorum_origins_k,
        "hill_exponent_n": 2.0,
        "antigen_quarantine_threshold": 1.5,
        "max_antigen_keys": 2048,
    }
    params.update(overrides)
    return TrailPolicy(**params)
