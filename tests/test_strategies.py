"""Tests for all 5 lane-selection strategies and Monte Carlo benchmark sanity."""

from backend.engine import (
    BenchmarkRequest,
    LaneGroundTruth,
    Scenario,
    SimulationConfig,
    StrategyName,
    Vehicle,
    VehicleCategory,
    build_public_scenario,
    evaluate_all_strategies,
    run_benchmark,
)


def _v(vid: str, category: VehicleCategory, service_sec: float) -> Vehicle:
    return Vehicle(
        id=vid,
        category=category,
        base_service_sec=service_sec,
        has_extended_check=False,
        extended_check_sec=0.0,
        total_service_sec=service_sec,
        length_m=10.5 if category in (VehicleCategory.TRUCK, VehicleCategory.BUS) else 4.6,
        blocks_sight=category in (VehicleCategory.TRUCK, VehicleCategory.BUS),
    )


def test_greedy_vs_weighted_load_on_sedans_vs_bus() -> None:
    """GreedyCount picks 1 bus over 2 sedans; WeightedLoad picks 2 sedans."""
    cfg = SimulationConfig(seed=5, num_lanes=2, p_check=0.0, alpha=0.5)
    lane_bus = LaneGroundTruth(
        lane_index=0,
        mu=1.0,
        vehicles=[_v("L0-V0", VehicleCategory.BUS, 22.0)],
        actual_wait_sec=22.0,
        expected_wait_sec=22.0,
        std_wait_sec=5.0,
    )
    lane_sedans = LaneGroundTruth(
        lane_index=1,
        mu=1.0,
        vehicles=[
            _v("L1-V0", VehicleCategory.SEDAN, 6.0),
            _v("L1-V1", VehicleCategory.SEDAN, 6.0),
        ],
        actual_wait_sec=12.0,
        expected_wait_sec=12.0,
        std_wait_sec=2.12,
    )
    scenario = Scenario(config=cfg, lanes=[lane_bus, lane_sedans])
    public = build_public_scenario(scenario)
    decisions = {d.strategy: d for d in evaluate_all_strategies(public, scenario)}

    assert decisions[StrategyName.GREEDY_COUNT].chosen_lane == 0
    assert decisions[StrategyName.WEIGHTED_LOAD].chosen_lane == 1
    assert decisions[StrategyName.RISK_AWARE_EV].chosen_lane == 1
    assert decisions[StrategyName.ORACLE].chosen_lane == 1
    assert decisions[StrategyName.ORACLE].regret_vs_oracle_sec == 0.0


def test_benchmark_informed_strategies_beat_random() -> None:
    """Over 200 Monte Carlo runs, WeightedLoad and RiskAwareEV should beat Random."""
    req = BenchmarkRequest(
        config=SimulationConfig(
            seed=1,
            traffic_load=0.65,
            heavy_vehicle_ratio=0.25,
            p_check=0.08,
            alpha=0.75,
        ),
        num_runs=200,
        base_seed=1000,
    )
    summary = run_benchmark(req)
    by_name = {r.strategy: r for r in summary.results}

    assert by_name[StrategyName.ORACLE].mean_regret_sec == 0.0
    assert by_name[StrategyName.ORACLE].win_rate == 1.0
    assert by_name[StrategyName.WEIGHTED_LOAD].mean_wait_sec < by_name[StrategyName.RANDOM].mean_wait_sec
    assert by_name[StrategyName.RISK_AWARE_EV].mean_wait_sec < by_name[StrategyName.RANDOM].mean_wait_sec
    assert by_name[StrategyName.RISK_AWARE_EV].p95_wait_sec < by_name[StrategyName.RANDOM].p95_wait_sec


def test_risk_aware_avoids_high_check_cargo_vehicle() -> None:
    """RiskAwareEV prefers a regular sedan over a cargo-loaded sedan with higher check risk."""
    cfg = SimulationConfig(
        seed=9,
        num_lanes=2,
        p_check=0.10,
        cargo_check_multiplier=4.0,
        alpha=0.75,
    )
    cargo_sedan = _v("L0-V0", VehicleCategory.SEDAN, 6.0).model_copy(
        update={"is_cargo": True}
    )
    normal_sedan = _v("L1-V0", VehicleCategory.SEDAN, 6.0)

    lane_cargo = LaneGroundTruth(
        lane_index=0,
        mu=1.0,
        vehicles=[cargo_sedan],
        actual_wait_sec=45.0,
        expected_wait_sec=20.0,
        std_wait_sec=18.0,
    )
    lane_normal = LaneGroundTruth(
        lane_index=1,
        mu=1.0,
        vehicles=[normal_sedan],
        actual_wait_sec=6.0,
        expected_wait_sec=9.5,
        std_wait_sec=11.0,
    )
    scenario = Scenario(config=cfg, lanes=[lane_cargo, lane_normal])
    public = build_public_scenario(scenario)
    decisions = {d.strategy: d for d in evaluate_all_strategies(public, scenario)}

    assert decisions[StrategyName.RISK_AWARE_EV].chosen_lane == 1

