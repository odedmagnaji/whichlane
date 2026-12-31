# WhichLane 🚗🚕🚚🚌

**Live Demo:** https://whichlane-game.vercel.app

A deterministic 5-lane checkpoint queue simulator, browser game, and Monte Carlo strategy benchmark.

## The Story
Inspired by the daily drive home from Ariel University: about 200 meters before a 5-lane checkpoint, your brain automatically switches into algorithm mode:
- A shorter lane looks tempting, until a single truck or bus stalls it.
- Any vehicle — even a regular sedan — has a random chance of a heavy-tail extended inspection delay.
- Booth service speeds (`mu_i`) vary slightly across lanes, and tall vehicles can block your view of what's queued ahead of them.
- Switching lanes mid-approach costs a merge penalty — and sometimes you watch the lane you abandoned cruise right past you.

**WhichLane** turns this everyday queueing dilemma into a clean, reproducible algorithmic playground and browser game.

## Features (v1 MVP)
- **3 Interactive Modes:**
  1. **Human vs. Bots:** Steer with keys `1–8`, arrow keys, or clicking lanes; switch lanes mid-approach with a merge penalty (`switch_penalty_sec`), then compare your wait, Switch Regret, and Oracle Regret against all 5 strategies on the same `seed`.
  2. **Auto-Simulation:** Watch any algorithm run on custom traffic loads, truck/bus ratios, `p_check`, risk aversion `α`, occlusion, and blocked lanes.
  3. **Monte Carlo Benchmark Lab:** Run 100–1,000+ seeded simulations and compare Mean Wait, P95 Wait, Win Rate, and Mean Regret.
- **Dynamic Lane Count & Barrier Closures:** Choose 2–8 total lanes, explicitly block lanes with barriers (funneling traffic into open lanes), or add a random lane-closure probability.
- **Approach Zones & Commit Line:** Free positioning during open approach (200m–80m), tight merge with penalty behind queues (80m–30m), and locked behind curbed islands past the 30m Commit Line.
- **Live 5x Queue-Drain Playback & Neutral Cargo Risk:** Watch all lanes race in 5x fast-forward with animated boom gates, guard booths, `CHECK!` stalls, and neutral commercial cargo / loaded roof-rack vehicles (`3.5×` inspection chance).
- **Shareable Challenges & Sound:** Copy a direct URL (`?seed=...`) so friends compete on the exact same checkpoint scenario, plus toggleable Web Audio sound effects.
- **Bilingual UI:** English by default with a one-click `EN / עב` Hebrew toggle (full RTL support).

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
