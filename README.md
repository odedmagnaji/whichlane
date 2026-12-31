# WhichLane 🚗🚕🚚🚌

[![Live Demo](https://img.shields.io/badge/Play%20Live-whichlane--game.vercel.app-22c55e?style=for-the-badge&logo=vercel)](https://whichlane-game.vercel.app)
[![Python](https://img.shields.io/badge/Python-FastAPI%20%2B%20Pydantic-3b82f6?style=for-the-badge&logo=python&logoColor=white)](https://fastapi.tiangolo.com/)
[![Tests](https://img.shields.io/badge/Tests-20%20Passed%20(pytest)-f59e0b?style=for-the-badge)](./tests)

> **A deterministic 5-lane checkpoint queue simulator, browser game, and Monte Carlo strategy benchmark — turning an everyday commute into queueing theory you can play.**

<p align="center">
  <img src="./assets/demo.gif" alt="WhichLane Live Gameplay Demo" width="860" />
</p>

<details>
<summary>📸 Static Screenshot (Full UI Overview)</summary>
<p align="center">
  <img src="./assets/screenshot.png" alt="WhichLane Checkpoint Simulator & Game" width="860" />
</p>
</details>

---

## The Story — Why I Built WhichLane

I'm a Computer Science student at **Ariel University**. Almost every time I drive home from campus, I pass through a 5-lane checkpoint. About **200 meters before the booths**, my brain automatically switches into algorithm mode:

- A shorter lane looks tempting — until a single truck or bus stalls it.
- Even a regular sedan has a random, heavy-tail chance of getting pulled into an extended inspection.
- Some booths operate slightly faster than others ($\mu_i$), and tall vehicles can block your line of sight to what's queued ahead of them.
- Sometimes two lanes are suddenly closed with barriers, funneling all traffic into the remaining three.
- And if you decide to switch lanes at the last second — you pay a merge penalty, get honked at, and sometimes watch the lane you just abandoned cruise right past you.

I built **WhichLane** to turn that daily commuter dilemma into a playful, reproducible engineering project: an interactive HTML5 Canvas arcade game backed by a pure deterministic Python simulation engine and a Monte Carlo lab that mathematically tests which lane-picking strategy actually wins.

---

## Features

- **3 Modes on One Deterministic Engine:**
  1. **Play (Human vs. Bots):** Steer with keys `1–8`, arrow keys, or arcade lane buttons across 3 realistic approach zones: **Open Approach (200m–80m)** → **Tight Merge (80m–30m, merge penalty)** → **Locked behind curbed islands past the 30m Commit Line**. Watch all lanes race in **5x Playback** with animated boom gates, guard booths, and `CHECK!` stalls, then compare your result against all 5 bots on the exact same `seed`.
  2. **Auto-Simulation:** Pick any algorithm and watch it handle custom traffic loads, truck/bus ratios, commercial cargo vehicles, booth speeds, occlusion, and barrier closures.
  3. **Monte Carlo Benchmark Lab:** Run 100–1,000+ deterministic seeded scenarios and compare **Mean Wait**, **P95 Wait**, **Win Rate**, and **Mean Regret vs. Oracle**.
- **Dynamic Lane Count & Barrier Closures:** Configure 2–8 lanes, explicitly block lanes with barriers (funneling queues into open lanes), or add a random closure probability.
- **Neutral Physical Vehicle Model:** Strictly neutral categories (`sedan`, `van`, `truck`, `bus`) plus neutral commercial cargo / loaded roof-rack indicators (`3.5×` inspection probability) — zero profiling.
- **Bilingual UI & Soundscape:** English by default with a one-click **`EN / עב`** Hebrew RTL toggle, 5 synthesized car/truck horn types, and neural Hebrew/English voice lines (with a Settings & Topbar mute switch).
- **Shareable Challenges:** Click **Share** to copy a direct `?seed=...` URL so friends play the exact same checkpoint scenario.

---

## Mathematical Model & Algorithm Comparison

Each open lane $i \in \{1, \dots, K\}$ has a booth service-rate multiplier $\mu_i \sim \mathcal{U}(0.85, 1.15)$ and a queue of $N_i$ vehicles. Each vehicle $v$ belongs to a neutral category $c \in \{\text{sedan}, \text{van}, \text{truck}, \text{bus}\}$ with base service time:

$$B_v \sim \mathcal{N}(\bar{b}_c, \sigma_c^2)$$

Independently, each vehicle triggers a heavy-tail extended inspection $I_v \sim \text{Bernoulli}(p_v)$ with log-normal delay $D_v$ ($\mathbb{E}[D_v] = 35\text{s},\ \text{Std}(D_v) = 12\text{s}$), where $p_v = p_{\text{check}}$ for regular vehicles and $p_v = \min(0.65,\ 3.5 \cdot p_{\text{check}})$ for commercial cargo / roof-rack vehicles.

The true lane clearing time is:

$$T_i = \frac{1}{\mu_i} \sum_{v \in \text{lane}_i} \left(B_v + I_v \cdot D_v\right)$$

### Expected Wait & Compound Variance (Law of Total Variance)
For each visible vehicle $v$, the expected service time and exact variance of the compound inspection delay $I_v \cdot D_v$ are:

$$\mathbb{E}[S_v] = \bar{b}_c + p_v \mathbb{E}[D]$$

$$\text{Var}(S_v) = \sigma_c^2 + p_v \left(\text{Var}(D) + (1 - p_v)\mathbb{E}[D]^2\right)$$

Summing across visible vehicles and dividing by booth speed $\mu_i$ gives $\mathbb{E}[T_i]$ and $\text{Std}(T_i) = \frac{1}{\mu_i}\sqrt{\sum_v \text{Var}(S_v)}$. When **Line-of-Sight Occlusion** is enabled and a tall vehicle (`truck`/`bus`) blocks the view ahead of it, `RiskAwareEV` adds a conservative hidden-queue mean and variance prior.

### The 5 Strategies Compared

| Strategy | Decision Rule | Strengths & Weaknesses |
| :--- | :--- | :--- |
| **`Random`** | Uniform random open lane (seeded) | Baseline; ignores all observable queue information. |
| **`GreedyCount`** | $\arg\min_i \|V_i^{\text{vis}}\|$ | Picks the shortest visible line. Fooled by trucks/buses and **collapses under occlusion** (a truck hiding 6 sedans looks like "1 car"). |
| **`WeightedLoad`** | $\arg\min_i \frac{1}{\mu_i}\sum_{v \in V_i^{\text{vis}}} \bar{b}_{c(v)}$ | Accounts for vehicle sizes and booth speed $\mu_i$, but ignores heavy-tail inspection variance and hidden occlusion risk. |
| **`RiskAwareEV`** | $\arg\min_i \left(\mathbb{E}[T_i] + \alpha \cdot \text{Std}(T_i)\right)$ | Penalizes both high expected wait **and** high variance (cargo check risk + occlusion uncertainty), sharply cutting P95 tail wait times. |
| **`Oracle`** | $\arg\min_i T_i$ (post-round only) | Omniscient lower bound used solely to measure **Regret** ($T_{\text{chosen}} - T_{\text{oracle}}$); never exposed during gameplay. |

### Switch Regret
If a driver switches lanes $m$ times in the tight merge zone (costing $m \cdot \text{penalty}$), **Switch Regret** measures whether switching actually paid off:

$$\text{SwitchRegret} = \left(T_{\text{final}} + m \cdot \text{penalty}\right) - T_{\text{initial}}$$

Negative values mean switching saved time; positive values mean you should have stayed put.

---

## Monte Carlo Benchmark Results (1,000 Seeded Runs)

Reproducible results with default settings (`num_lanes=5`, `traffic_load=0.6`, `heavy_vehicle_ratio=0.20`, `cargo_ratio=0.15`, `p_check=0.08`, `alpha=0.75`, `base_seed=1000`):

### Full Visibility (`occlusion_enabled = False`)

| Strategy | Mean Wait | P95 Wait | Win Rate | Mean Regret vs. Oracle |
| :--- | ---: | ---: | ---: | ---: |
| `Random` | 79.73s | 156.14s | 19.4% | +44.12s |
| `GreedyCount` | 46.03s | 100.36s | 58.9% | +10.43s |
| `WeightedLoad` | 43.89s | 98.63s | 67.6% | +8.29s |
| **`RiskAwareEV`** | **43.15s** | **93.07s** | **67.2%** | **+7.55s** |
| `Oracle` *(lower bound)* | 35.60s | 66.02s | 100.0% | +0.00s |

### With Line-of-Sight Occlusion (`occlusion_enabled = True`)

| Strategy | Mean Wait | P95 Wait | Win Rate | Mean Regret vs. Oracle |
| :--- | ---: | ---: | ---: | ---: |
| `GreedyCount` | 83.29s | 159.91s | 17.1% | +47.69s |
| `Random` | 79.73s | 156.14s | 19.4% | +44.12s |
| `WeightedLoad` | 68.82s | 152.50s | 34.6% | +33.22s |
| **`RiskAwareEV`** | **60.62s** | **144.36s** | **44.0%** | **+25.02s** |
| `Oracle` *(lower bound)* | 35.60s | 66.02s | 100.0% | +0.00s |

> **Key Takeaway:** Under line-of-sight occlusion, naive `GreedyCount` actually performs **worse than picking a lane at random** (83.29s vs. 79.73s), because tall trucks hiding long queues look artificially short. `RiskAwareEV` beats `GreedyCount` by **22.7 seconds per commute** and wins **2.5× more often**.

---

## Architecture

```text
whichlane/
├── main.py                  # Root FastAPI entrypoint (Vercel auto-detection)
├── backend/
│   ├── main.py              # FastAPI app + static frontend mount
│   ├── api/routes.py        # REST endpoints (/scenario, /evaluate, /auto-sim, /benchmark, /voice)
│   └── engine/              # Pure deterministic simulation engine (decoupled from HTTP/UI)
│       ├── models.py        # Pydantic models & neutral category specs
│       ├── generator.py     # Seeded scenario, barrier closure & heavy-tail delay generator
│       ├── simulator.py     # Public view projection, occlusion & Switch Regret evaluation
│       ├── strategies.py    # Random, GreedyCount, WeightedLoad, RiskAwareEV, Oracle
│       └── benchmark.py     # Seeded Monte Carlo runner
├── frontend/
│   ├── index.html
│   ├── styles.css           # Vibrant anime/arcade daylight UI
│   ├── audio/               # Neural HE/EN voice clips
│   └── js/                  # Vanilla JS + HTML5 Canvas 2D renderer, Web Audio SFX, i18n
└── tests/                   # 20 pytest unit & API integration tests
```

The simulation engine in `backend/engine/` is 100% pure and decoupled from FastAPI and the Canvas UI — ready to support future WebSocket multiplayer rooms competing on the same `seed`.

---

## Quick Start (Local Development)

```powershell
# 1. Create virtual environment & install dependencies
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Run the test suite (20 tests)
.\.venv\Scripts\python.exe -m pytest -v

# 3. Start the local server
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload
```

Then open `http://127.0.0.1:8000` — or play the hosted version directly at **[whichlane-game.vercel.app](https://whichlane-game.vercel.app)**.
