"""Deterministic seeded scenario generator for WhichLane."""

from __future__ import annotations

import math
import random

from .models import (
    CATEGORY_SPECS,
    LaneGroundTruth,
    Scenario,
    SimulationConfig,
    Vehicle,
    VehicleCategory,
)


def _sample_category(rng: random.Random, heavy_ratio: float) -> VehicleCategory:
    """Sample a neutral vehicle category given the heavy vehicle ratio."""
    roll = rng.random()
    if roll < heavy_ratio:
        # Split heavy vehicles: 60% truck, 40% bus
        return VehicleCategory.TRUCK if rng.random() < 0.6 else VehicleCategory.BUS
    # Split light vehicles: 75% sedan, 25% van
    return VehicleCategory.SEDAN if rng.random() < 0.75 else VehicleCategory.VAN


def _sample_heavy_tail_delay(
    rng: random.Random,
    mean_sec: float,
    std_sec: float,
) -> float:
    """Sample a right-skewed log-normal extended inspection delay."""
    variance = std_sec * std_sec
    sigma_sq = math.log(1.0 + variance / (mean_sec * mean_sec))
    sigma = math.sqrt(sigma_sq)
    mu_ln = math.log(mean_sec) - 0.5 * sigma_sq
    delay = rng.lognormvariate(mu_ln, sigma)
    return round(min(120.0, max(10.0, delay)), 2)


def _effective_check_prob(config: SimulationConfig, is_cargo: bool) -> float:
    """Return per-vehicle extended inspection probability (elevated for commercial cargo)."""
    if is_cargo:
        return min(0.65, config.p_check * config.cargo_check_multiplier)
    return config.p_check


def _compute_analytical_lane_stats(
    vehicles: list[Vehicle],
    mu: float,
    config: SimulationConfig,
) -> tuple[float, float]:
    """Compute exact analytical E[T] and StdDev(T) for a lane's vehicle list."""
    d_mean = config.check_delay_mean_sec
    d_var = config.check_delay_std_sec ** 2

    total_mean = 0.0
    total_var = 0.0
    for vehicle in vehicles:
        spec = CATEGORY_SPECS[vehicle.category]
        p = _effective_check_prob(config, vehicle.is_cargo)
        check_mean = p * d_mean
        check_var = p * (d_var + (1.0 - p) * (d_mean ** 2))
        total_mean += spec.mean_service_sec + check_mean
        total_var += (spec.std_service_sec ** 2) + check_var

    expected_wait = total_mean / mu
    std_wait = math.sqrt(total_var) / mu
    return round(expected_wait, 2), round(std_wait, 2)


def _select_closed_lanes(rng: random.Random, config: SimulationConfig) -> set[int]:
    """Deterministically pick which lanes are blocked by barriers (always >= 1 open)."""
    all_indices = list(range(config.num_lanes))
    closed: set[int] = set()

    if config.closed_lanes_count > 0:
        closed.update(rng.sample(all_indices, config.closed_lanes_count))

    if config.random_lane_closure_prob > 0.0:
        for idx in all_indices:
            if idx not in closed and len(closed) < config.num_lanes - 1:
                if rng.random() < config.random_lane_closure_prob:
                    closed.add(idx)

    return closed


def generate_scenario(config: SimulationConfig) -> Scenario:
    """Generate a fully deterministic checkpoint scenario from config.seed."""
    rng = random.Random(config.seed)
    lanes: list[LaneGroundTruth] = []

    closed_lanes = _select_closed_lanes(rng, config)
    open_count = max(1, config.num_lanes - len(closed_lanes))
    # Traffic funnels into remaining open lanes when barriers close lanes
    funnel_factor = (config.num_lanes / open_count) ** 0.65

    # Scale average queue size smoothly with traffic_load in [0.1, 1.0]
    mean_queue_len = (1.5 + config.traffic_load * 7.5) * funnel_factor
    queue_std = max(1.0, mean_queue_len * 0.35)

    for lane_idx in range(config.num_lanes):
        mu = round(rng.uniform(0.85, 1.15), 2)
        if lane_idx in closed_lanes:
            lanes.append(
                LaneGroundTruth(
                    lane_index=lane_idx,
                    mu=mu,
                    is_closed=True,
                    vehicles=[],
                    actual_wait_sec=0.0,
                    expected_wait_sec=0.0,
                    std_wait_sec=0.0,
                )
            )
            continue

        raw_count = round(rng.gauss(mean_queue_len, queue_std))
        vehicle_count = max(1, min(14, raw_count))

        vehicles: list[Vehicle] = []
        actual_raw_service = 0.0

        for v_idx in range(vehicle_count):
            category = _sample_category(rng, config.heavy_vehicle_ratio)
            spec = CATEGORY_SPECS[category]
            is_cargo = (
                category in (VehicleCategory.SEDAN, VehicleCategory.VAN)
                and rng.random() < config.cargo_ratio
            )
            base_service = round(
                max(2.0, rng.gauss(spec.mean_service_sec, spec.std_service_sec)),
                2,
            )
            eff_p_check = _effective_check_prob(config, is_cargo)
            has_check = rng.random() < eff_p_check
            extended_delay = (
                _sample_heavy_tail_delay(
                    rng,
                    config.check_delay_mean_sec,
                    config.check_delay_std_sec,
                )
                if has_check
                else 0.0
            )
            total_service = round(base_service + extended_delay, 2)
            actual_raw_service += total_service

            vehicles.append(
                Vehicle(
                    id=f"L{lane_idx}-V{v_idx}",
                    category=category,
                    base_service_sec=base_service,
                    has_extended_check=has_check,
                    extended_check_sec=extended_delay,
                    total_service_sec=total_service,
                    length_m=spec.length_m,
                    blocks_sight=spec.blocks_sight,
                    is_cargo=is_cargo,
                )
            )

        actual_wait = round(actual_raw_service / mu, 2)
        expected_wait, std_wait = _compute_analytical_lane_stats(
            vehicles, mu, config
        )

        lanes.append(
            LaneGroundTruth(
                lane_index=lane_idx,
                mu=mu,
                vehicles=vehicles,
                actual_wait_sec=actual_wait,
                expected_wait_sec=expected_wait,
                std_wait_sec=std_wait,
            )
        )

    return Scenario(config=config, lanes=lanes)
