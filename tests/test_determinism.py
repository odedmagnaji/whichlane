"""Tests verifying strict seed determinism across scenario generation, strategies, and benchmarks."""

from backend.engine import (
    BenchmarkRequest,
    PlayerAction,
    SimulationConfig,
    evaluate_round,
    generate_scenario,
    run_benchmark,
)


def test_identical_seed_produces_identical_scenario() -> None:
    cfg = SimulationConfig(seed=2026, traffic_load=0.7, p_check=0.12)
    s1 = generate_scenario(cfg)
    s2 = generate_scenario(cfg)
    assert s1.model_dump() == s2.model_dump()


def test_different_seeds_produce_different_scenarios() -> None:
    s1 = generate_scenario(SimulationConfig(seed=101))
    s2 = generate_scenario(SimulationConfig(seed=102))
    assert s1.model_dump() != s2.model_dump()


def test_round_evaluation_is_deterministic() -> None:
    cfg = SimulationConfig(seed=77, occlusion_enabled=True)
    action = PlayerAction(initial_lane=0, final_lane=2, switch_count=1)
    ev1 = evaluate_round(generate_scenario(cfg), action)
    ev2 = evaluate_round(generate_scenario(cfg), action)
    assert ev1.model_dump() == ev2.model_dump()


def test_benchmark_is_deterministic() -> None:
    req = BenchmarkRequest(
        config=SimulationConfig(seed=1, traffic_load=0.65, heavy_vehicle_ratio=0.25),
        num_runs=30,
        base_seed=500,
    )
    b1 = run_benchmark(req)
    b2 = run_benchmark(req)
    assert b1.model_dump() == b2.model_dump()
