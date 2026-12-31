"""Core simulator: public view projection, occlusion, and round evaluation."""

from __future__ import annotations

from .models import (
    PlayerAction,
    PublicLaneView,
    PublicScenario,
    PublicVehicle,
    RoundEvaluation,
    Scenario,
)
from .strategies import evaluate_all_strategies


def build_public_scenario(scenario: Scenario) -> PublicScenario:
    """Create a client-safe view of the scenario without leaking hidden check delays.

    When `config.occlusion_enabled` is True, the tall vehicle (`truck` or `bus`)
    closest to the approaching player hides all vehicles queued ahead of it
    (closer to the checkpoint booth).
    """
    public_lanes: list[PublicLaneView] = []
    occlusion = scenario.config.occlusion_enabled

    for lane in scenario.lanes:
        start_visible_idx = 0
        has_occlusion = False

        if occlusion:
            # Vehicles are ordered 0 (at booth) .. N-1 (closest to approaching player).
            # The last tall vehicle blocks line-of-sight to any vehicles with index < tall_idx.
            tall_indices = [
                idx for idx, v in enumerate(lane.vehicles) if v.blocks_sight
            ]
            if tall_indices:
                last_tall_idx = tall_indices[-1]
                if last_tall_idx > 0:
                    start_visible_idx = last_tall_idx
                    has_occlusion = True

        visible = [
            PublicVehicle(
                id=v.id,
                category=v.category,
                length_m=v.length_m,
                blocks_sight=v.blocks_sight,
                is_cargo=v.is_cargo,
            )
            for v in lane.vehicles[start_visible_idx:]
        ]

        public_lanes.append(
            PublicLaneView(
                lane_index=lane.lane_index,
                mu=lane.mu,
                is_closed=lane.is_closed,
                visible_vehicles=[] if lane.is_closed else visible,
                has_occlusion=False if lane.is_closed else has_occlusion,
            )
        )

    return PublicScenario(config=scenario.config, lanes=public_lanes)


def evaluate_round(
    scenario: Scenario,
    player_action: PlayerAction,
) -> RoundEvaluation:
    """Evaluate a player's decision (including lane switches) against all bots and Oracle."""
    num_lanes = len(scenario.lanes)
    if not (0 <= player_action.initial_lane < num_lanes):
        raise ValueError(
            f"initial_lane must be in [0, {num_lanes - 1}], got {player_action.initial_lane}"
        )
    if not (0 <= player_action.final_lane < num_lanes):
        raise ValueError(
            f"final_lane must be in [0, {num_lanes - 1}], got {player_action.final_lane}"
        )
    if scenario.lanes[player_action.initial_lane].is_closed:
        raise ValueError(f"initial_lane {player_action.initial_lane} is closed.")
    if scenario.lanes[player_action.final_lane].is_closed:
        raise ValueError(f"final_lane {player_action.final_lane} is closed.")

    effective_switches = player_action.switch_count
    if player_action.final_lane != player_action.initial_lane and effective_switches == 0:
        effective_switches = 1

    public_scenario = build_public_scenario(scenario)
    strategies = evaluate_all_strategies(public_scenario, scenario)

    oracle_decision = next(s for s in strategies if s.strategy.value == "Oracle")
    oracle_lane = oracle_decision.chosen_lane
    oracle_wait = oracle_decision.actual_wait_sec

    switch_penalty_total = round(
        effective_switches * scenario.config.switch_penalty_sec, 2
    )
    no_switch_wait = scenario.lanes[player_action.initial_lane].actual_wait_sec
    player_wait = round(
        scenario.lanes[player_action.final_lane].actual_wait_sec
        + switch_penalty_total,
        2,
    )
    switch_regret = round(player_wait - no_switch_wait, 2)
    player_regret_vs_oracle = round(player_wait - oracle_wait, 2)

    return RoundEvaluation(
        seed=scenario.config.seed,
        player_initial_lane=player_action.initial_lane,
        player_final_lane=player_action.final_lane,
        switch_count=effective_switches,
        switch_penalty_total_sec=switch_penalty_total,
        player_wait_sec=player_wait,
        no_switch_wait_sec=no_switch_wait,
        switch_regret_sec=switch_regret,
        oracle_lane=oracle_lane,
        oracle_wait_sec=oracle_wait,
        player_regret_vs_oracle_sec=player_regret_vs_oracle,
        strategies=strategies,
        lanes=scenario.lanes,
    )
