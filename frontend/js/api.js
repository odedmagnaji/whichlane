/**
 * Thin API client for WhichLane FastAPI backend.
 */
async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API ${url} failed (${response.status}): ${errText}`);
  }
  return response.json();
}

export const api = {
  fetchScenario(config) {
    return postJson("/api/scenario", config);
  },
  evaluateRound(config, action) {
    return postJson("/api/evaluate", { config, action });
  },
  runAutoSim(config, strategy) {
    return postJson("/api/auto-sim", { config, strategy });
  },
  runBenchmark(config, num_runs, base_seed) {
    return postJson("/api/benchmark", { config, num_runs, base_seed });
  },
};
