# WhichLane — Project Rules & Agent Guidelines

This document defines the permanent rules, architecture standards, and workflow requirements for the **WhichLane** project. Every agent working in this repository must follow these guidelines at all times.

---

## 1. Language Rules (Mandatory)
- **Conversation & Communication:** Always communicate with the user strictly in **Hebrew** (explanations, plans, status updates, questions, summaries).
- **Code & Technical Artifacts:** All file names, directory names, identifiers, variables, functions, classes, types, API fields, tests, and Git commit messages must be in clean, standard **English**.
- **Game UI Language:** English by default, with a quick toggle button to switch between English and Hebrew (`EN / עב`) without complicating the MVP.

---

## 2. Neutral Simulation Model & Ethics
- Vehicles must be represented **strictly by neutral physical categories**: `sedan`, `van`, `truck`, `bus`.
- Each category has its own base service-time distribution and physical length/height (for optional line-of-sight occlusion).
- Every vehicle — regardless of category — has an independent random probability `p_check` of experiencing a heavy-tail extended inspection delay.
- **No profiling:** Never model, label, or differentiate vehicles by nationality, driver identity, license plate origin, or car brand/model.
- **Visuals & Privacy/Security:** Keep the 2D top-down Canvas rendering stylized, playful, and cartoonish (inspired by a generic 5-lane checkpoint/toll-plaza approach). Never commit or embed real-world checkpoint photographs or sensitive location details.

---

## 3. Architecture & Technical Standards
- **Tech Stack (v1 MVP):**
  - **Backend:** Python with `FastAPI`, `Uvicorn`, `Pydantic`, and `pytest`.
  - **Frontend:** Vanilla JavaScript, HTML5 Canvas, and CSS (no heavy frontend bundler in v1).
- **Core Simulation Engine:**
  - Keep the simulation engine pure, deterministic, and completely decoupled from FastAPI routes and UI rendering.
  - All randomness must flow through an explicit `seed` (using isolated RNG instances, never global `random` state) so the human player and all bot strategies are evaluated on the exact same scenario.
  - Core mechanics: 5 lanes (~200 m approach), per-lane booth service-rate factor (`mu_i`), heavy-tail inspection probability (`p_check`), lane-switching penalty (`switch_penalty_sec`), and optional partial occlusion behind tall vehicles (`truck`, `bus`).
- **Strategies:**
  - `Random`
  - `GreedyCount`
  - `WeightedLoad`
  - `RiskAwareEV` (minimizing `E[T_i] + alpha * StdDev(T_i)`)
  - `Oracle` (strictly for post-round Regret calculation — never exposed to the player or bots before a round ends).
- **Future-Readiness (Post-MVP):**
  - Structure scenario generation, state transitions, and evaluation cleanly so a future multiplayer mode (e.g., WebSockets with friends competing on the same `seed`) can be layered on without rewriting the core engine.

---

## 4. Three Application Modes (v1 MVP)
1. **Human vs. Bots (Game Mode):** Player controls their car (keys `1`–`5`, arrow keys, or click), can switch lanes mid-approach at the cost of `switch_penalty_sec`, and sees a post-round comparison vs. all strategies, Switch Regret (seconds gained/lost by switching), and Regret vs. Oracle.
2. **Auto-Simulation Mode:** Visual simulation driven by a selected algorithm with interactive sliders for traffic load, truck/bus ratio, `p_check`, `switch_penalty_sec`, risk-aversion `alpha`, and occlusion toggle.
3. **Monte Carlo Benchmark Lab:** Runs hundreds/thousands of seeded scenarios and compares mean wait time, P95 wait time, win rate, and Regret vs. Oracle across all strategies.

---

## 5. Quality, Testing & Documentation Gates
- **Tests Before Completion:** Always run the automated test suite (`pytest`) and verify that all tests pass before finishing any change. Add unit/integration tests for every new engine rule, strategy, or API endpoint.
- **Determinism Verification:** Verify that identical seeds produce identical scenarios and outcomes across runs.
- **Documentation:** Keep `README.md` (project story, algorithm explanation, setup/run instructions, demo placeholder) and `AGENTS.md` accurate and up to date whenever behavior or structure changes.
- **Git & GitHub Workflow (Mandatory):** After every completed action or change (once tests pass), commit all changes with a clean English commit message and push to the `whichlane` GitHub repository (`odedmagnaji/whichlane`).
- **Portfolio Quality:** Maintain clean formatting, clear modular boundaries, type hints, and concise docstrings suitable for a public GitHub repository.
