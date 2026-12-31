---
description: Permanent project rules for WhichLane (mirrors root AGENTS.md)
trigger: always_on
---

Always follow the full project rules defined in `@[AGENTS.md](../../AGENTS.md)` at the repository root:
- Communicate with the user strictly in Hebrew.
- Write all code, identifiers, tests, and commits in clean English.
- Game UI: English by default with a quick toggle to Hebrew.
- Use strictly neutral vehicle categories (`sedan`, `van`, `truck`, `bus`) with independent random `p_check` heavy-tail delays.
- Keep the simulation engine pure, deterministic (explicit `seed`), and decoupled from FastAPI/UI (future WebSocket multiplayer ready).
- Run `pytest`, update documentation, and commit + push to GitHub (`odedmagnaji/whichlane`) after every completed action.
