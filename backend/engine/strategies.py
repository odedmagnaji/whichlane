"""Lane-selection strategies for WhichLane."""

from __future__ import annotations

import math
import random

from .models import (
    CATEGORY_SPECS,
    PublicLaneView,
    PublicScenario,
    Scenario,
    SimulationConfig,
    StrategyDecision,
    StrategyName,
)


def estimate_lane_distribution(
    lane: PublicLaneView,
    config: SimulationConfig,
) -> tuple[float, float]:
    """Estimate (E[T_i], StdDev(T_i)) from visible vehicles, cargo risk, booth speed, and occlusion."""
    d_mean = config.check_delay_mean_sec
    d_var = config.check_delay_std_sec ** 2

    total_mean = 0.0
    total_var = 0.0

    for vehicle in lane.visible_vehicles:
        spec = CATEGORY_SPECS[vehicle.category]
        p = (
            min(0.65, config.p_check * config.cargo_check_multiplier)
            if vehicle.is_cargo
            else config.p_check
        )
        check_mean = p * d_mean
        check_var = p * (d_var + (1.0 - p) * (d_mean ** 2))
        total_mean += spec.mean_service_sec + check_mean
        total_var += (spec.std_service_sec ** 2) + check_var

    # When a tall vehicle blocks line-of-sight ahead of it, add a conservative
    # prior for potentially hidden vehicles closer to the booth.
    if lane.has_occlusion:
        p_base = config.p_check
        base_check_mean = p_base * d_mean
        base_check_var = p_base * (d_var + (1.0 - p_base) * (d_mean ** 2))
        expected_hidden_cars = max(0.5, config.traffic_load * 2.5)
        avg_vehicle_mean = 9.5 + base_check_mean
        avg_vehicle_var = 25.0 + base_check_var
        total_mean += expected_hidden_cars * avg_vehicle_mean
        total_var += expected_hidden_cars * avg_vehicle_var + (
            0.5 * expected_hidden_cars * (avg_vehicle_mean ** 2)
        )

    expected_wait = total_mean / lane.mu
    std_wait = math.sqrt(total_var) / lane.mu
    return round(expected_wait, 4), round(std_wait, 4)


def _score_lanes(
    strategy: StrategyName,
    public_scenario: PublicScenario,
    full_scenario: Scenario | None = None,
) -> tuple[int, list[float]]:
    """Return (chosen_lane_index, per_lane_scores) for a given strategy.

    Closed lanes are ineligible and receive a sentinel score of -1.0.
    """
    lanes = public_scenario.lanes
    config = public_scenario.config
    open_indices = [i for i, lane in enumerate(lanes) if not lane.is_closed]
    if not open_indices:
        raise ValueError("Scenario must have at least one open lane.")

    if strategy == StrategyName.RANDOM:
        # Isolated deterministic RNG derived from scenario seed
        rng = random.Random(config.seed + 9973)
        chosen = rng.choice(open_indices)
        scores = [
            -1.0 if lanes[i].is_closed else (1.0 if i == chosen else 0.0)
            for i in range(len(lanes))
        ]
        return chosen, scores

    if strategy == StrategyName.GREEDY_COUNT:
        scores = [
            -1.0 if lane.is_closed else float(len(lane.visible_vehicles))
            for lane in lanes
        ]
        chosen = min(open_indices, key=lambda i: (scores[i], i))
        return chosen, scores

    if strategy == StrategyName.WEIGHTED_LOAD:
        scores = []
        for lane in lanes:
            if lane.is_closed:
                scores.append(-1.0)
                continue
            raw_load = sum(
                CATEGORY_SPECS[v.category].mean_service_sec
                for v in lane.visible_vehicles
            )
            scores.append(round(raw_load / lane.mu, 2))
        chosen = min(open_indices, key=lambda i: (scores[i], i))
        return chosen, scores

    if strategy == StrategyName.RISK_AWARE_EV:
        scores = []
        for lane in lanes:
            if lane.is_closed:
                scores.append(-1.0)
                continue
            expected_t, std_t = estimate_lane_distribution(lane, config)
            scores.append(round(expected_t + config.alpha * std_t, 2))
        chosen = min(open_indices, key=lambda i: (scores[i], i))
        return chosen, scores

    if strategy == StrategyName.ORACLE:
        if full_scenario is None:
            raise ValueError("Oracle strategy requires full ground-truth scenario.")
        scores = [
            -1.0 if lane.is_closed else lane.actual_wait_sec
            for lane in full_scenario.lanes
        ]
        chosen = min(open_indices, key=lambda i: (scores[i], i))
        return chosen, scores

    raise ValueError(f"Unsupported strategy: {strategy}")


def choose_lane_for_strategy(
    strategy: StrategyName,
    public_scenario: PublicScenario,
    full_scenario: Scenario,
) -> StrategyDecision:
    """Run a single strategy and compute its actual wait and regret vs Oracle."""
    chosen_lane, scores = _score_lanes(strategy, public_scenario, full_scenario)
    oracle_wait = min(
        lane.actual_wait_sec for lane in full_scenario.lanes if not lane.is_closed
    )
    actual_wait = full_scenario.lanes[chosen_lane].actual_wait_sec
    regret = round(actual_wait - oracle_wait, 2)

    return StrategyDecision(
        strategy=strategy,
        chosen_lane=chosen_lane,
        actual_wait_sec=actual_wait,
        regret_vs_oracle_sec=regret,
        lane_scores=scores,
    )


def evaluate_all_strategies(
    public_scenario: PublicScenario,
    full_scenario: Scenario,
) -> list[StrategyDecision]:
    """Evaluate all 5 strategies on the exact same scenario."""
    return [
        choose_lane_for_strategy(strategy, public_scenario, full_scenario)
        for strategy in (
            StrategyName.RANDOM,
            StrategyName.GREEDY_COUNT,
            StrategyName.WEIGHTED_LOAD,
            StrategyName.RISK_AWARE_EV,
            StrategyName.ORACLE,
        )
    ]
