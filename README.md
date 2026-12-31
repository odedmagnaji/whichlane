# WhichLane 🚗🚕🚚🚌

A deterministic 5-lane checkpoint queue simulator, browser game, and Monte Carlo strategy benchmark.

## The Story
Inspired by the daily drive home from Ariel University: about 200 meters before a 5-lane checkpoint, your brain automatically switches into algorithm mode:
- A shorter lane looks tempting, until a single truck or bus stalls it.
- Any vehicle — even a regular sedan — has a random chance of a heavy-tail extended inspection delay.
- Booth service speeds (`mu_i`) vary slightly across lanes, and tall vehicles can block your view of what's queued ahead of them.
- Switching lanes mid-approach costs a merge penalty — and sometimes you watch the lane you abandoned cruise right past you.

**WhichLane** turns this everyday queueing dilemma into a clean, reproducible algorithmic playground and browser game.

## Architecture (v1 MVP)
- **Backend:** Python (`FastAPI`, `Uvicorn`, `Pydantic`, `pytest`)
- **Core Engine (`backend/engine/`):** Pure, deterministic, seeded simulation engine decoupled from HTTP and UI layers (designed to support future WebSocket multiplayer on the same `seed`).
- **Neutral Vehicle Model:** Strictly neutral physical categories (`sedan`, `van`, `truck`, `bus`) with independent per-vehicle `p_check` heavy-tail delays.
- **Strategies Compared:**
  - `Random`
  - `GreedyCount` (fewest visible vehicles)
  - `WeightedLoad` (expected base service time divided by booth speed `mu_i`)
  - `RiskAwareEV` (minimizing `E[T_i] + alpha * StdDev(T_i)` with compound check-delay variance & occlusion uncertainty)
  - `Oracle` (post-round benchmark for Regret calculation only)

## Quick Start

```powershell
# 1. Create virtual environment & install dependencies
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Run the test suite
.\.venv\Scripts\python.exe -m pytest -v

# 3. Start the API server
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload
```

## Demo
> *(Gameplay GIF coming soon in Stage 2!)*
