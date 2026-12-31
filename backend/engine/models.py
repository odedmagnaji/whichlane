"""Data models and default parameters for the WhichLane simulation engine."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from pydantic import BaseModel, Field, model_validator


class VehicleCategory(str, Enum):
    """Strictly neutral physical vehicle categories."""

    SEDAN = "sedan"
    VAN = "van"
    TRUCK = "truck"
    BUS = "bus"


@dataclass(frozen=True)
class CategorySpec:
    """Physical and base service-time specification for a vehicle category."""

    mean_service_sec: float
    std_service_sec: float
    length_m: float
    blocks_sight: bool


CATEGORY_SPECS: dict[VehicleCategory, CategorySpec] = {
    VehicleCategory.SEDAN: CategorySpec(
        mean_service_sec=6.0,
        std_service_sec=1.5,
        length_m=4.6,
        blocks_sight=False,
    ),
    VehicleCategory.VAN: CategorySpec(
        mean_service_sec=10.0,
        std_service_sec=2.5,
        length_m=5.8,
        blocks_sight=False,
    ),
    VehicleCategory.TRUCK: CategorySpec(
        mean_service_sec=18.0,
        std_service_sec=4.5,
        length_m=10.5,
        blocks_sight=True,
    ),
    VehicleCategory.BUS: CategorySpec(
        mean_service_sec=22.0,
        std_service_sec=5.0,
        length_m=12.5,
        blocks_sight=True,
    ),
}


class StrategyName(str, Enum):
    """Supported lane-selection strategies."""

    RANDOM = "Random"
    GREEDY_COUNT = "GreedyCount"
    WEIGHTED_LOAD = "WeightedLoad"
    RISK_AWARE_EV = "RiskAwareEV"
    ORACLE = "Oracle"


class SimulationConfig(BaseModel):
    """Configurable parameters controlling a WhichLane scenario."""

    seed: int = Field(default=42, description="Deterministic RNG seed.")
    num_lanes: int = Field(default=5, ge=2, le=8)
    approach_distance_m: float = Field(default=200.0, gt=0.0, le=1000.0)
    traffic_load: float = Field(
        default=0.6,
        ge=0.1,
        le=1.0,
        description="Controls average queue depth per lane.",
    )
    heavy_vehicle_ratio: float = Field(
        default=0.20,
        ge=0.0,
        le=0.8,
        description="Combined share of trucks and buses.",
    )
    p_check: float = Field(
        default=0.08,
        ge=0.0,
        le=0.5,
        description="Independent per-vehicle probability of extended inspection.",
    )
    cargo_ratio: float = Field(
        default=0.15,
        ge=0.0,
        le=0.5,
        description="Share of sedans/vans carrying commercial cargo or loaded roof-racks (higher check probability).",
    )
    cargo_check_multiplier: float = Field(
        default=3.5,
        ge=1.0,
        le=6.0,
        description="Multiplier applied to p_check for commercial cargo / loaded vehicles (capped at 0.65).",
    )
    check_delay_mean_sec: float = Field(default=35.0, ge=5.0, le=120.0)
    check_delay_std_sec: float = Field(default=12.0, ge=1.0, le=60.0)
    switch_penalty_sec: float = Field(default=7.0, ge=0.0, le=30.0)
    alpha: float = Field(
        default=0.75,
        ge=0.0,
        le=3.0,
        description="Risk-aversion coefficient for RiskAwareEV.",
    )
    occlusion_enabled: bool = Field(
        default=False,
        description="When true, trucks and buses hide vehicles queued ahead of them.",
    )
    closed_lanes_count: int = Field(
        default=0,
        ge=0,
        le=6,
        description="Number of lanes explicitly blocked by barriers (must leave at least 1 open).",
    )
    random_lane_closure_prob: float = Field(
        default=0.0,
        ge=0.0,
        le=0.5,
        description="Optional per-lane probability of an unexpected barrier closure.",
    )

    @model_validator(mode="after")
    def _validate_open_lanes(self) -> "SimulationConfig":
        if self.closed_lanes_count >= self.num_lanes:
            raise ValueError("closed_lanes_count must be strictly less than num_lanes.")
        return self


class Vehicle(BaseModel):
    """Ground-truth representation of a vehicle in a lane queue."""

    id: str
    category: VehicleCategory
    base_service_sec: float
    has_extended_check: bool
    extended_check_sec: float
    total_service_sec: float
    length_m: float
    blocks_sight: bool
    is_cargo: bool = Field(
        default=False,
        description="Neutral commercial cargo / loaded roof-rack indicator with elevated inspection chance.",
    )


class PublicVehicle(BaseModel):
    """Client-safe vehicle view during active play (no hidden check delays)."""

    id: str
    category: VehicleCategory
    length_m: float
    blocks_sight: bool
    is_cargo: bool = False


class LaneGroundTruth(BaseModel):
    """Full ground-truth state of a single lane (revealed only post-round)."""

    lane_index: int
    mu: float = Field(description="Booth service speed multiplier (higher is faster).")
    is_closed: bool = Field(
        default=False,
        description="True when the lane is blocked by a barrier.",
    )
    vehicles: list[Vehicle] = Field(
        description="Ordered from booth (index 0) to back of queue (index -1)."
    )
    actual_wait_sec: float
    expected_wait_sec: float
    std_wait_sec: float


class Scenario(BaseModel):
    """Complete deterministic ground-truth scenario."""

    config: SimulationConfig
    lanes: list[LaneGroundTruth]


class PublicLaneView(BaseModel):
    """Client-safe view of a lane during active play."""

    lane_index: int
    mu: float
    is_closed: bool = False
    visible_vehicles: list[PublicVehicle]
    has_occlusion: bool = Field(
        default=False,
        description="True when a tall vehicle hides vehicles queued closer to the booth.",
    )


class PublicScenario(BaseModel):
    """Client-safe scenario view (never leaks Oracle or extended check outcomes)."""

    config: SimulationConfig
    lanes: list[PublicLaneView]


class PlayerAction(BaseModel):
    """Lane choice and optional mid-approach lane switches made by the player."""

    initial_lane: int = Field(ge=0)
    final_lane: int = Field(ge=0)
    switch_count: int = Field(default=0, ge=0)


class StrategyDecision(BaseModel):
    """Outcome of a single strategy evaluated on a scenario."""

    strategy: StrategyName
    chosen_lane: int
    actual_wait_sec: float
    regret_vs_oracle_sec: float
    lane_scores: list[float]


class RoundEvaluation(BaseModel):
    """Post-round comparison of the player against all strategies and Oracle."""

    seed: int
    player_initial_lane: int
    player_final_lane: int
    switch_count: int
    switch_penalty_total_sec: float
    player_wait_sec: float
    no_switch_wait_sec: float
    switch_regret_sec: float = Field(
        description="Positive means switching cost extra seconds; negative means switching saved time."
    )
    oracle_lane: int
    oracle_wait_sec: float
    player_regret_vs_oracle_sec: float
    strategies: list[StrategyDecision]
    lanes: list[LaneGroundTruth]


class BenchmarkRequest(BaseModel):
    """Request parameters for a seeded Monte Carlo benchmark."""

    config: SimulationConfig = Field(default_factory=SimulationConfig)
    num_runs: int = Field(default=500, ge=10, le=5000)
    base_seed: int = Field(default=1000)


class StrategyBenchmarkStats(BaseModel):
    """Aggregated Monte Carlo metrics for a single strategy."""

    strategy: StrategyName
    mean_wait_sec: float
    p95_wait_sec: float
    win_rate: float
    mean_regret_sec: float


class BenchmarkSummary(BaseModel):
    """Aggregated results of a Monte Carlo benchmark run."""

    num_runs: int
    base_seed: int
    config: SimulationConfig
    results: list[StrategyBenchmarkStats]
