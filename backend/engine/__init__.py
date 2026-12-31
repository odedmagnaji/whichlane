"""Pure deterministic simulation engine for WhichLane."""

from .benchmark import run_benchmark
from .generator import generate_scenario
from .models import (
    CATEGORY_SPECS,
    BenchmarkRequest,
    BenchmarkSummary,
    CategorySpec,
    LaneGroundTruth,
    PlayerAction,
    PublicLaneView,
    PublicScenario,
    PublicVehicle,
    RoundEvaluation,
    Scenario,
    SimulationConfig,
    StrategyBenchmarkStats,
    StrategyDecision,
    StrategyName,
    Vehicle,
    VehicleCategory,
)
from .simulator import build_public_scenario, evaluate_round
from .strategies import (
    choose_lane_for_strategy,
    estimate_lane_distribution,
    evaluate_all_strategies,
)

__all__ = [
    "CATEGORY_SPECS",
    "BenchmarkRequest",
    "BenchmarkSummary",
    "CategorySpec",
    "LaneGroundTruth",
    "PlayerAction",
    "PublicLaneView",
    "PublicScenario",
    "PublicVehicle",
    "RoundEvaluation",
    "Scenario",
    "SimulationConfig",
    "StrategyBenchmarkStats",
    "StrategyDecision",
    "StrategyName",
    "Vehicle",
    "VehicleCategory",
    "build_public_scenario",
    "choose_lane_for_strategy",
    "estimate_lane_distribution",
    "evaluate_all_strategies",
    "evaluate_round",
    "generate_scenario",
    "run_benchmark",
]
