"""REST API endpoints for WhichLane."""

from __future__ import annotations

from pathlib import Path
import tempfile

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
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


_VOICE_SPECS: dict[tuple[str, str], tuple[str, str, str, str]] = {
    ("he", "license"): ("מי נתן לך רישיון?!", "he-IL-AvriNeural", "+8%", "+2Hz"),
    ("he", "yalla"): ("יאללה סע אח שלי!", "he-IL-AvriNeural", "+14%", "-18Hz"),
    ("he", "pass"): ("אדוני, אתה יכול לנסוע!", "he-IL-HilaNeural", "+2%", "+0Hz"),
    ("en", "license"): ("Who gave you a driver license?!", "en-US-GuyNeural", "+10%", "+0Hz"),
    ("en", "yalla"): ("Come on buddy, let us move!", "en-US-ChristopherNeural", "+12%", "-6Hz"),
    ("en", "pass"): ("Sir, you are clear to go!", "en-US-JennyNeural", "+2%", "+0Hz"),
}


@router.get("/voice/{lang}/{kind}")
async def get_voice_clip(lang: str, kind: str) -> FileResponse:
    """Serve pre-generated or lazily-cached neural voice MP3 clips."""
    key = (lang.lower(), kind.lower())
    if key not in _VOICE_SPECS:
        raise HTTPException(status_code=404, detail="Unknown voice clip")

    filename = f"{key[0]}_{key[1]}.mp3"
    local_static = Path(__file__).resolve().parent.parent.parent / "frontend" / "audio" / filename
    headers = {"Cache-Control": "public, max-age=86400, s-maxage=31536000"}
    if local_static.exists():
        return FileResponse(str(local_static), media_type="audio/mpeg", headers=headers)

    cache_dir = Path(tempfile.gettempdir()) / "whichlane_audio"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cached_path = cache_dir / filename
    if not cached_path.exists():
        import edge_tts

        text, voice, rate, pitch = _VOICE_SPECS[key]
        comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
        await comm.save(str(cached_path))

    return FileResponse(str(cached_path), media_type="audio/mpeg", headers=headers)
