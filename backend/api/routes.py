"""REST API endpoints for WhichLane."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.engine import (
    BenchmarkRequest,
    BenchmarkSummary,
    PlayerAction,
    PublicScenario,
    RoundEvaluation,
    SimulationConfig,
    StrategyName,
    build_public_scenario,
    choose_lane_for_strategy,
    evaluate_round,
    generate_scenario,
    run_benchmark,
)

router = APIRouter(prefix="/api", tags=["whichlane"])


class EvaluateRoundRequest(BaseModel):
    """Payload to evaluate a completed player round on a seeded scenario."""

    config: SimulationConfig = Field(default_factory=SimulationConfig)
    action: PlayerAction


class AutoSimRequest(BaseModel):
    """Payload to run an automated visual simulation for a chosen strategy."""

    config: SimulationConfig = Field(default_factory=SimulationConfig)
    strategy: StrategyName = StrategyName.RISK_AWARE_EV


class AutoSimResponse(BaseModel):
    """Response containing both the public view and full evaluation for auto-sim."""

    strategy: StrategyName
    public_scenario: PublicScenario
    evaluation: RoundEvaluation


@router.get("/health")
def health_check() -> dict[str, str]:
    """Simple health probe."""
    return {"status": "ok", "service": "whichlane"}


@router.post("/scenario", response_model=PublicScenario)
def create_scenario(config: SimulationConfig) -> PublicScenario:
    """Generate a deterministic scenario and return only the client-safe view."""
    scenario = generate_scenario(config)
    return build_public_scenario(scenario)


@router.post("/evaluate", response_model=RoundEvaluation)
def evaluate_player_round(payload: EvaluateRoundRequest) -> RoundEvaluation:
    """Evaluate the player's lane choice & switches against all bots and Oracle."""
    scenario = generate_scenario(payload.config)
    try:
        return evaluate_round(scenario, payload.action)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/auto-sim", response_model=AutoSimResponse)
def run_auto_sim(payload: AutoSimRequest) -> AutoSimResponse:
    """Run a selected strategy on a seeded scenario and return full replay data."""
    scenario = generate_scenario(payload.config)
    public_scenario = build_public_scenario(scenario)
    decision = choose_lane_for_strategy(payload.strategy, public_scenario, scenario)
    action = PlayerAction(
        initial_lane=decision.chosen_lane,
        final_lane=decision.chosen_lane,
        switch_count=0,
    )
    evaluation = evaluate_round(scenario, action)
    return AutoSimResponse(
        strategy=payload.strategy,
        public_scenario=public_scenario,
        evaluation=evaluation,
    )


@router.post("/benchmark", response_model=BenchmarkSummary)
def run_monte_carlo_benchmark(payload: BenchmarkRequest) -> BenchmarkSummary:
    """Run a seeded Monte Carlo benchmark comparing all strategies."""
    return run_benchmark(payload)
