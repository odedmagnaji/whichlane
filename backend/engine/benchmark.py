"""Monte Carlo benchmark runner for comparing WhichLane strategies."""

from __future__ import annotations

import math

from .generator import generate_scenario
from .models import (
    BenchmarkRequest,
    BenchmarkSummary,
    StrategyBenchmarkStats,
    StrategyName,
)
from .simulator import build_public_scenario
from .strategies import evaluate_all_strategies


def _percentile(values: list[float], pct: float) -> float:
    """Compute a linear-interpolated percentile from a non-empty list of floats."""
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    rank = (pct / 100.0) * (len(ordered) - 1)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return ordered[low]
    weight = rank - low
    return ordered[low] * (1.0 - weight) + ordered[high] * weight


def run_benchmark(request: BenchmarkRequest) -> BenchmarkSummary:
    """Run Monte Carlo simulations over consecutive deterministic seeds."""
    ordered_strategies = [
        StrategyName.RANDOM,
        StrategyName.GREEDY_COUNT,
        StrategyName.WEIGHTED_LOAD,
        StrategyName.RISK_AWARE_EV,
        StrategyName.ORACLE,
    ]
    waits: dict[StrategyName, list[float]] = {s: [] for s in ordered_strategies}
    regrets: dict[StrategyName, list[float]] = {s: [] for s in ordered_strategies}
    wins: dict[StrategyName, int] = {s: 0 for s in ordered_strategies}

    for offset in range(request.num_runs):
        run_config = request.config.model_copy(
            update={"seed": request.base_seed + offset}
        )
        scenario = generate_scenario(run_config)
        public_scenario = build_public_scenario(scenario)
        decisions = evaluate_all_strategies(public_scenario, scenario)

        for decision in decisions:
            waits[decision.strategy].append(decision.actual_wait_sec)
            regrets[decision.strategy].append(decision.regret_vs_oracle_sec)
            if decision.regret_vs_oracle_sec <= 1e-6:
                wins[decision.strategy] += 1

    results: list[StrategyBenchmarkStats] = []
    for strategy in ordered_strategies:
        s_waits = waits[strategy]
        s_regrets = regrets[strategy]
        results.append(
            StrategyBenchmarkStats(
                strategy=strategy,
                mean_wait_sec=round(sum(s_waits) / len(s_waits), 2),
                p95_wait_sec=round(_percentile(s_waits, 95.0), 2),
                win_rate=round(wins[strategy] / request.num_runs, 4),
                mean_regret_sec=round(sum(s_regrets) / len(s_regrets), 2),
            )
        )

    return BenchmarkSummary(
        num_runs=request.num_runs,
        base_seed=request.base_seed,
        config=request.config,
        results=results,
    )
