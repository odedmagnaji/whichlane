"""Tests for public view privacy, occlusion mechanics, and switch regret math."""

import pytest

from backend.engine import (
    LaneGroundTruth,
    PlayerAction,
    Scenario,
    SimulationConfig,
    Vehicle,
    VehicleCategory,
    build_public_scenario,
    evaluate_round,
    generate_scenario,
)


def _make_vehicle(vid: str, category: VehicleCategory, service_sec: float) -> Vehicle:
    blocks = category in (VehicleCategory.TRUCK, VehicleCategory.BUS)
    return Vehicle(
        id=vid,
        category=category,
        base_service_sec=service_sec,
        has_extended_check=False,
        extended_check_sec=0.0,
        total_service_sec=service_sec,
        length_m=10.5 if blocks else 4.6,
        blocks_sight=blocks,
    )


def test_public_scenario_never_leaks_hidden_fields() -> None:
    scenario = generate_scenario(SimulationConfig(seed=42, p_check=0.5))
    public = build_public_scenario(scenario)
    dumped = public.model_dump()

    for lane in dumped["lanes"]:
        assert "actual_wait_sec" not in lane
        assert "expected_wait_sec" not in lane
        for vehicle in lane["visible_vehicles"]:
            assert "has_extended_check" not in vehicle
            assert "extended_check_sec" not in vehicle
            assert "total_service_sec" not in vehicle


def test_occlusion_hides_vehicles_ahead_of_last_tall_vehicle() -> None:
    cfg = SimulationConfig(seed=1, num_lanes=2, occlusion_enabled=True)
    lane0 = LaneGroundTruth(
        lane_index=0,
        mu=1.0,
        vehicles=[
            _make_vehicle("L0-V0", VehicleCategory.SEDAN, 6.0),
            _make_vehicle("L0-V1", VehicleCategory.VAN, 10.0),
            _make_vehicle("L0-V2", VehicleCategory.TRUCK, 18.0),
            _make_vehicle("L0-V3", VehicleCategory.SEDAN, 6.0),
        ],
        actual_wait_sec=40.0,
        expected_wait_sec=40.0,
        std_wait_sec=5.0,
    )
    lane1 = LaneGroundTruth(
        lane_index=1,
        mu=1.0,
        vehicles=[
            _make_vehicle("L1-V0", VehicleCategory.BUS, 22.0),
            _make_vehicle("L1-V1", VehicleCategory.SEDAN, 6.0),
        ],
        actual_wait_sec=28.0,
        expected_wait_sec=28.0,
        std_wait_sec=5.0,
    )
    scenario = Scenario(config=cfg, lanes=[lane0, lane1])
    public = build_public_scenario(scenario)

    # Lane 0: truck at index 2 hides index 0 and 1 -> only V2 and V3 are visible
    assert public.lanes[0].has_occlusion is True
    assert [v.id for v in public.lanes[0].visible_vehicles] == ["L0-V2", "L0-V3"]

    # Lane 1: bus is at index 0 (front of booth), nothing ahead of it to hide
    assert public.lanes[1].has_occlusion is False
    assert [v.id for v in public.lanes[1].visible_vehicles] == ["L1-V0", "L1-V1"]


def test_switch_regret_positive_and_negative() -> None:
    cfg = SimulationConfig(seed=1, num_lanes=2, switch_penalty_sec=7.0)
    lane0 = LaneGroundTruth(
        lane_index=0,
        mu=1.0,
        vehicles=[_make_vehicle("L0-V0", VehicleCategory.BUS, 40.0)],
        actual_wait_sec=40.0,
        expected_wait_sec=40.0,
        std_wait_sec=4.0,
    )
    lane1 = LaneGroundTruth(
        lane_index=1,
        mu=1.0,
        vehicles=[_make_vehicle("L1-V0", VehicleCategory.SEDAN, 15.0)],
        actual_wait_sec=15.0,
        expected_wait_sec=15.0,
        std_wait_sec=2.0,
    )
    scenario = Scenario(config=cfg, lanes=[lane0, lane1])

    # Smart switch: 40s -> 15s + 7s penalty = 22s (saved 18s -> switch_regret = -18.0)
    ev_good = evaluate_round(
        scenario, PlayerAction(initial_lane=0, final_lane=1, switch_count=1)
    )
    assert ev_good.player_wait_sec == 22.0
    assert ev_good.switch_regret_sec == -18.0
    assert ev_good.player_regret_vs_oracle_sec == 7.0

    # Bad switch: 15s -> 40s + 7s penalty = 47s (lost 32s -> switch_regret = +32.0)
    ev_bad = evaluate_round(
        scenario, PlayerAction(initial_lane=1, final_lane=0, switch_count=1)
    )
    assert ev_bad.player_wait_sec == 47.0
    assert ev_bad.switch_regret_sec == 32.0


def test_invalid_lane_index_raises_value_error() -> None:
    scenario = generate_scenario(SimulationConfig(seed=42, num_lanes=5))
    with pytest.raises(ValueError):
        evaluate_round(scenario, PlayerAction(initial_lane=0, final_lane=5))


def test_closed_lanes_are_blocked_and_strategies_avoid_them() -> None:
    cfg = SimulationConfig(seed=99, num_lanes=5, closed_lanes_count=2)
    scenario = generate_scenario(cfg)
    closed = [l for l in scenario.lanes if l.is_closed]
    open_lanes = [l for l in scenario.lanes if not l.is_closed]

    assert len(closed) == 2
    assert len(open_lanes) == 3
    assert all(len(l.vehicles) == 0 for l in closed)

    # Picking a closed lane raises ValueError
    with pytest.raises(ValueError):
        evaluate_round(
            scenario,
            PlayerAction(initial_lane=open_lanes[0].lane_index, final_lane=closed[0].lane_index),
        )

    # Picking an open lane evaluates cleanly and no bot picks a closed lane
    ev = evaluate_round(
        scenario,
        PlayerAction(initial_lane=open_lanes[0].lane_index, final_lane=open_lanes[0].lane_index),
    )
    closed_indices = {l.lane_index for l in closed}
    for strat in ev.strategies:
        assert strat.chosen_lane not in closed_indices


def test_random_lane_closure_always_leaves_at_least_one_open_lane() -> None:
    cfg = SimulationConfig(seed=7, num_lanes=3, random_lane_closure_prob=0.5)
    scenario = generate_scenario(cfg)
    open_lanes = [l for l in scenario.lanes if not l.is_closed]
    assert len(open_lanes) >= 1

