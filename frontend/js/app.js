import { api } from "./api.js";
import { createI18n } from "./i18n.js";
import { CheckpointRenderer } from "./renderer.js";
import { SoundFX } from "./sound.js";

const i18n = createI18n("en");
const sfx = new SoundFX();

const canvas = document.getElementById("gameCanvas");
const renderer = new CheckpointRenderer(canvas, i18n);

const els = {
  muteToggleBtn: document.getElementById("muteToggleBtn"),
  shareBtn: document.getElementById("shareBtn"),
  shareModal: document.getElementById("shareModal"),
  closeShareModalBtn: document.getElementById("closeShareModalBtn"),
  shareWhatsapp: document.getElementById("shareWhatsapp"),
  shareTelegram: document.getElementById("shareTelegram"),
  shareLinkedin: document.getElementById("shareLinkedin"),
  shareX: document.getElementById("shareX"),
  shareNativeBtn: document.getElementById("shareNativeBtn"),
  shareUrlInput: document.getElementById("shareUrlInput"),
  copyShareUrlBtn: document.getElementById("copyShareUrlBtn"),
  langToggleBtn: document.getElementById("langToggleBtn"),
  tabBtns: document.querySelectorAll(".tab-btn"),
  canvasContainer: document.getElementById("canvasContainer"),
  benchmarkContainer: document.getElementById("benchmarkContainer"),
  resultsCard: document.getElementById("resultsCard"),
  resultsTitle: document.getElementById("resultsTitle"),
  resultsBadge: document.getElementById("resultsBadge"),
  resultsKpis: document.getElementById("resultsKpis"),
  resultsTableBody: document.getElementById("resultsTableBody"),
  autoSimStrategyGroup: document.getElementById("autoSimStrategyGroup"),
  autoStrategySelect: document.getElementById("autoStrategySelect"),
  controlsHint: document.getElementById("controlsHint"),
  primaryActionBtn: document.getElementById("primaryActionBtn"),
  lockInBtn: document.getElementById("lockInBtn"),
  skipPlaybackBtn: document.getElementById("skipPlaybackBtn"),
  randomSeedBtn: document.getElementById("randomSeedBtn"),
  laneButtonsBar: document.getElementById("laneButtonsBar"),
  toastBanner: document.getElementById("toastBanner"),
  hudSeed: document.getElementById("hudSeed"),
  hudDistance: document.getElementById("hudDistance"),
  hudZone: document.getElementById("hudZone"),
  hudLane: document.getElementById("hudLane"),
  hudSwitches: document.getElementById("hudSwitches"),
  // Settings
  seedInput: document.getElementById("seedInput"),
  numLanesRange: document.getElementById("numLanesRange"),
  numLanesVal: document.getElementById("numLanesVal"),
  closedLanesRange: document.getElementById("closedLanesRange"),
  closedLanesVal: document.getElementById("closedLanesVal"),
  randomClosureRange: document.getElementById("randomClosureRange"),
  randomClosureVal: document.getElementById("randomClosureVal"),
  trafficLoadRange: document.getElementById("trafficLoadRange"),
  trafficLoadVal: document.getElementById("trafficLoadVal"),
  heavyRatioRange: document.getElementById("heavyRatioRange"),
  heavyRatioVal: document.getElementById("heavyRatioVal"),
  cargoRatioRange: document.getElementById("cargoRatioRange"),
  cargoRatioVal: document.getElementById("cargoRatioVal"),
  pCheckRange: document.getElementById("pCheckRange"),
  pCheckVal: document.getElementById("pCheckVal"),
  switchPenaltyRange: document.getElementById("switchPenaltyRange"),
  switchPenaltyVal: document.getElementById("switchPenaltyVal"),
  alphaRange: document.getElementById("alphaRange"),
  alphaVal: document.getElementById("alphaVal"),
  occlusionToggle: document.getElementById("occlusionToggle"),
  soundToggle: document.getElementById("soundToggle"),
  // Benchmark
  benchRuns: document.getElementById("benchRuns"),
  benchBaseSeed: document.getElementById("benchBaseSeed"),
  runBenchBtn: document.getElementById("runBenchBtn"),
  benchResultsArea: document.getElementById("benchResultsArea"),
};

const TIGHT_ZONE_M = 80;
const COMMIT_LINE_M = 30;
const PLAYBACK_DURATION_MS = 3600;

const state = {
  mode: "game",
  phase: "idle", // "idle" | "approaching" | "playback" | "finished"
  zone: "open", // "open" | "tight" | "locked"
  publicScenario: null,
  evaluation: null,
  isAutoSimRun: false,
  autoSimStrategyName: "",
  initialLane: -1,
  playerLane: -1,
  switchCount: 0,
  approachProgress: 0,
  playerVisualX: null,
  approachStartTime: 0,
  approachDurationMs: 7500,
  playbackStartTime: 0,
  playbackTimeSec: 0,
  playbackMaxSec: 60,
  checkSoundPlayed: false,
  toastTimeout: null,
};

function triggerVoice(kind) {
  sfx.playVoice(kind, i18n.getLang());
}

function syncMuteUI(isMuted) {
  els.muteToggleBtn.textContent = isMuted ? "🔇" : "🔊";
  if (els.soundToggle) els.soundToggle.checked = !isMuted;
}

function renderLaneButtons() {
  if (!state.publicScenario || !els.laneButtonsBar) return;
  const lanes = state.publicScenario.lanes;
  els.laneButtonsBar.innerHTML = lanes
    .map((lane) => {
      const idx = lane.lane_index;
      const cls = [
        "lane-btn",
        `lane-c${idx % 8}`,
        state.playerLane === idx ? "active" : "",
        lane.is_closed ? "closed" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `<button class="${cls}" data-lane="${idx}" ${lane.is_closed ? "disabled" : ""}>[${idx + 1}] ${i18n.t("canvasLanePrefix")}${idx + 1}</button>`;
    })
    .join("");

  els.laneButtonsBar.querySelectorAll(".lane-btn").forEach((btn) => {
    btn.addEventListener("click", () => selectLane(Number(btn.dataset.lane)));
  });
}

function generateFreshSeed() {
  return Math.floor(Math.random() * 89999) + 10000;
}

function applyQueryParamsOnLoad() {
  const params = new URLSearchParams(window.location.search);
  if (params.has("seed")) els.seedInput.value = params.get("seed");
  if (params.has("lanes")) els.numLanesRange.value = params.get("lanes");
  if (params.has("closed")) els.closedLanesRange.value = params.get("closed");
  if (params.has("occ")) els.occlusionToggle.checked = params.get("occ") === "1";
  if (params.has("cargo")) els.cargoRatioRange.value = params.get("cargo");
  if (params.has("load")) els.trafficLoadRange.value = params.get("load");
}

function readConfig() {
  const numLanes = Number(els.numLanesRange.value);
  const closedLanes = Math.min(Number(els.closedLanesRange.value), numLanes - 1);
  return {
    seed: Math.max(1, Number(els.seedInput.value) || 42),
    num_lanes: numLanes,
    approach_distance_m: 200.0,
    traffic_load: Number(els.trafficLoadRange.value),
    heavy_vehicle_ratio: Number(els.heavyRatioRange.value),
    cargo_ratio: Number(els.cargoRatioRange.value),
    p_check: Number(els.pCheckRange.value),
    switch_penalty_sec: Number(els.switchPenaltyRange.value),
    alpha: Number(els.alphaRange.value),
    occlusion_enabled: Boolean(els.occlusionToggle.checked),
    closed_lanes_count: closedLanes,
    random_lane_closure_prob: Number(els.randomClosureRange.value),
  };
}

function showToast(msg, variant = "default") {
  els.toastBanner.textContent = msg;
  els.toastBanner.className = variant === "success" ? "toast toast-success" : "toast";
  clearTimeout(state.toastTimeout);
  state.toastTimeout = setTimeout(() => {
    els.toastBanner.classList.add("hidden");
  }, 3000);
}

async function copyTextReliable(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function syncSliderLabels() {
  const numLanes = Number(els.numLanesRange.value);
  els.numLanesVal.textContent = String(numLanes);
  els.closedLanesRange.max = String(Math.max(0, numLanes - 1));
  if (Number(els.closedLanesRange.value) >= numLanes) {
    els.closedLanesRange.value = String(numLanes - 1);
  }
  els.closedLanesVal.textContent = els.closedLanesRange.value;
  els.randomClosureVal.textContent = `${Math.round(Number(els.randomClosureRange.value) * 100)}%`;
  els.trafficLoadVal.textContent = `${Math.round(Number(els.trafficLoadRange.value) * 100)}%`;
  els.heavyRatioVal.textContent = `${Math.round(Number(els.heavyRatioRange.value) * 100)}%`;
  els.cargoRatioVal.textContent = `${Math.round(Number(els.cargoRatioRange.value) * 100)}%`;
  els.pCheckVal.textContent = `${Math.round(Number(els.pCheckRange.value) * 100)}%`;
  els.switchPenaltyVal.textContent = `${Number(els.switchPenaltyRange.value).toFixed(1)}s`;
  els.alphaVal.textContent = Number(els.alphaRange.value).toFixed(2);
}

function computeZone(remainingM) {
  if (remainingM <= COMMIT_LINE_M) return "locked";
  if (remainingM <= TIGHT_ZONE_M) return "tight";
  return "open";
}

function updateHud() {
  const cfg = readConfig();
  els.hudSeed.textContent = `#${cfg.seed}`;
  const remainingM = Math.max(0, Math.round((1 - state.approachProgress) * cfg.approach_distance_m));
  els.hudDistance.textContent = `${remainingM}m`;

  if (state.phase === "playback") {
    els.hudZone.textContent = i18n.t("zonePlayback");
    els.hudZone.className = "zone-pill zone-tight";
  } else {
    const prevZone = state.zone;
    state.zone = state.phase === "idle" ? "open" : computeZone(remainingM);

    if (prevZone === "open" && state.zone === "tight") {
      state.initialLane = state.playerLane;
    }
    if (prevZone !== "locked" && state.zone === "locked" && state.phase === "approaching") {
      sfx.playCommitLock();
    }

    if (state.zone === "open") {
      els.hudZone.textContent = i18n.t("zoneOpen");
      els.hudZone.className = "zone-pill zone-open";
    } else if (state.zone === "tight") {
      els.hudZone.textContent = i18n.t("zoneTight");
      els.hudZone.className = "zone-pill zone-tight";
    } else {
      els.hudZone.textContent = i18n.t("zoneLocked");
      els.hudZone.className = "zone-pill zone-locked";
    }
  }

  els.hudLane.textContent = state.playerLane >= 0 ? `L${state.playerLane + 1}` : "—";
  els.hudSwitches.textContent = String(state.switchCount);
  renderLaneButtons();
}

function firstOpenLane(scenario) {
  const open = scenario.lanes.find((l) => !l.is_closed);
  return open ? open.lane_index : 0;
}

async function loadPreviewScenario() {
  const cfg = readConfig();
  const pub = await api.fetchScenario(cfg);
  state.publicScenario = pub;
  state.evaluation = null;
  state.phase = "idle";
  state.zone = "open";
  state.approachProgress = 0;
  state.switchCount = 0;
  state.playerLane = firstOpenLane(pub);
  state.initialLane = state.playerLane;
  state.playerVisualX = null;
  els.resultsCard.classList.add("hidden");
  els.lockInBtn.classList.add("hidden");
  els.skipPlaybackBtn.classList.add("hidden");
  updatePrimaryButtonText();
  updateHud();
}

function updatePrimaryButtonText() {
  if (state.mode === "autosim") {
    els.primaryActionBtn.textContent = i18n.t("runAutoSim");
  } else if (state.phase === "finished") {
    els.primaryActionBtn.textContent = i18n.t("playAgain");
  } else {
    els.primaryActionBtn.textContent = i18n.t("startRound");
  }
  els.controlsHint.textContent =
    state.mode === "autosim" ? i18n.t("controlsHintAuto") : i18n.t("controlsHint");
}

async function startGameRound(autoRotateSeed = false) {
  if (autoRotateSeed) {
    els.seedInput.value = String(generateFreshSeed());
  }
  await loadPreviewScenario();
  state.isAutoSimRun = false;
  state.phase = "approaching";
  state.approachStartTime = performance.now();
  state.approachProgress = 0;
  sfx.startAmbientHonks();
  els.lockInBtn.classList.remove("hidden");
  updateHud();
}

function selectLane(targetIdx) {
  if (!state.publicScenario) return;
  if (state.mode !== "game") return;
  if (state.phase === "playback" || state.phase === "finished") return;

  const lanes = state.publicScenario.lanes;
  if (targetIdx < 0 || targetIdx >= lanes.length) return;
  if (lanes[targetIdx].is_closed) {
    sfx.playBlocked();
    triggerVoice("license");
    showToast(i18n.t("toastBlocked"));
    return;
  }
  if (targetIdx === state.playerLane) return;

  if (state.phase === "approaching" && state.zone === "locked") {
    sfx.playBlocked();
    triggerVoice("license");
    showToast(i18n.t("toastLocked"));
    return;
  }

  if (state.phase === "idle" || state.zone === "open") {
    state.playerLane = targetIdx;
    state.initialLane = targetIdx;
    sfx.playSwitch(false);
    if (state.phase === "approaching") {
      showToast(i18n.t("toastSwitchedFree", targetIdx + 1));
    }
  } else if (state.zone === "tight") {
    state.playerLane = targetIdx;
    state.switchCount += 1;
    sfx.playSwitch(true);
    triggerVoice("license");
    const pen = Number(els.switchPenaltyRange.value).toFixed(1);
    showToast(i18n.t("toastSwitched", targetIdx + 1, pen));
  }
  updateHud();
}

function beginPlayback(evaluation, isAutoSim, strategyName = "") {
  state.evaluation = evaluation;
  state.isAutoSimRun = isAutoSim;
  state.autoSimStrategyName = strategyName;
  state.phase = "playback";
  state.approachProgress = 1;
  state.zone = "locked";
  state.playbackStartTime = performance.now();
  state.playbackTimeSec = 0;
  state.checkSoundPlayed = false;

  const openWaits = evaluation.lanes
    .filter((l) => !l.is_closed)
    .map((l) => l.actual_wait_sec);
  state.playbackMaxSec = Math.max(12, ...openWaits);

  els.lockInBtn.classList.add("hidden");
  els.skipPlaybackBtn.classList.remove("hidden");
  updateHud();
}

function completePlayback() {
  if (state.phase !== "playback") return;
  state.phase = "finished";
  state.playbackTimeSec = state.playbackMaxSec;
  els.skipPlaybackBtn.classList.add("hidden");
  updateHud();
  sfx.playFinish(state.evaluation.player_regret_vs_oracle_sec <= 0.01);
  renderRoundResults(state.evaluation, state.isAutoSimRun, state.autoSimStrategyName);
  updatePrimaryButtonText();
}

async function finishGameRound() {
  if (state.phase !== "approaching") return;
  state.phase = "playback"; // prevent duplicate triggers
  els.lockInBtn.classList.add("hidden");

  const cfg = readConfig();
  const action = {
    initial_lane: state.initialLane,
    final_lane: state.playerLane,
    switch_count: state.switchCount,
  };
  const ev = await api.evaluateRound(cfg, action);
  beginPlayback(ev, false);
}

async function startAutoSim() {
  const cfg = readConfig();
  const strategy = els.autoStrategySelect.value;
  els.primaryActionBtn.disabled = true;
  try {
    const res = await api.runAutoSim(cfg, strategy);
    state.publicScenario = res.public_scenario;
    state.playerLane = res.evaluation.player_final_lane;
    state.initialLane = state.playerLane;
    state.switchCount = 0;
    state.playerVisualX = null;
    beginPlayback(res.evaluation, true, strategy);
  } finally {
    els.primaryActionBtn.disabled = false;
  }
}

function renderRoundResults(ev, isAutoSim, autoStrategyName = "") {
  els.resultsCard.classList.remove("hidden");
  els.resultsTitle.textContent = isAutoSim
    ? `${i18n.t("autoSimResults")} (${autoStrategyName})`
    : i18n.t("roundResults");

  if (ev.player_regret_vs_oracle_sec <= 0.01) {
    els.resultsBadge.textContent = i18n.t("badgeOptimal");
    els.resultsBadge.className = "badge badge-good";
  } else if (ev.player_regret_vs_oracle_sec <= 8.0) {
    els.resultsBadge.textContent = i18n.t("badgeGreat");
    els.resultsBadge.className = "badge badge-good";
  } else {
    els.resultsBadge.textContent = i18n.t("badgeTough");
    els.resultsBadge.className = "badge badge-warn";
  }

  const sr = ev.switch_regret_sec;
  const srSign = sr > 0 ? "+" : "";
  const srClass = sr < 0 ? "kpi-good" : sr > 0 ? "kpi-bad" : "kpi-neutral";

  els.resultsKpis.innerHTML = `
    <div class="kpi-box">
      <div class="kpi-title">${i18n.t("kpiYourWait")}</div>
      <div class="kpi-value kpi-neutral">${ev.player_wait_sec.toFixed(1)}s</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-title">${i18n.t("kpiSwitchRegret")}</div>
      <div class="kpi-value ${srClass}">${srSign}${sr.toFixed(1)}s</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-title">${i18n.t("kpiOracleRegret")}</div>
      <div class="kpi-value ${ev.player_regret_vs_oracle_sec === 0 ? "kpi-good" : "kpi-bad"}">+${ev.player_regret_vs_oracle_sec.toFixed(1)}s</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-title">${i18n.t("kpiOracleBest")}</div>
      <div class="kpi-value kpi-good">L${ev.oracle_lane + 1} (${ev.oracle_wait_sec.toFixed(1)}s)</div>
    </div>
  `;

  const rows = [];
  if (!isAutoSim) {
    rows.push({
      name: i18n.t("youLabel"),
      lane: ev.player_final_lane + 1,
      wait: ev.player_wait_sec,
      regret: ev.player_regret_vs_oracle_sec,
      cls: "highlight-player",
    });
  }
  for (const s of ev.strategies) {
    rows.push({
      name: s.strategy,
      lane: s.chosen_lane + 1,
      wait: s.actual_wait_sec,
      regret: s.regret_vs_oracle_sec,
      cls: s.strategy === "Oracle" ? "highlight-oracle" : "",
    });
  }
  rows.sort((a, b) => a.wait - b.wait);

  els.resultsTableBody.innerHTML = rows
    .map(
      (r) => `
      <tr class="${r.cls}">
        <td>${r.name}</td>
        <td class="mono">L${r.lane}</td>
        <td class="mono">${r.wait.toFixed(1)}s</td>
        <td class="mono">+${r.regret.toFixed(1)}s</td>
      </tr>
    `
    )
    .join("");
}

async function handleRunBenchmark() {
  const cfg = readConfig();
  const numRuns = Number(els.benchRuns.value);
  const baseSeed = Number(els.benchBaseSeed.value) || 1000;
  els.runBenchBtn.disabled = true;
  els.runBenchBtn.textContent = i18n.t("runningBenchmark");

  try {
    const summary = await api.runBenchmark(cfg, numRuns, baseSeed);
    renderBenchmarkResults(summary);
  } finally {
    els.runBenchBtn.disabled = false;
    els.runBenchBtn.textContent = i18n.t("runBenchmark");
  }
}

function renderBenchmarkResults(summary) {
  const maxWait = Math.max(...summary.results.map((r) => r.mean_wait_sec), 1);

  const barsHtml = summary.results
    .map((r) => {
      const pct = Math.round((r.mean_wait_sec / maxWait) * 100);
      const cls = r.strategy === "Oracle" ? "bar-fill oracle" : "bar-fill";
      return `
        <div class="bar-row">
          <strong>${r.strategy}</strong>
          <div class="bar-track"><div class="${cls}" style="width:${pct}%"></div></div>
          <span class="mono">${r.mean_wait_sec.toFixed(1)}s</span>
        </div>
      `;
    })
    .join("");

  const tableRows = summary.results
    .map(
      (r) => `
      <tr class="${r.strategy === "Oracle" ? "highlight-oracle" : ""}">
        <td><strong>${r.strategy}</strong></td>
        <td class="mono">${r.mean_wait_sec.toFixed(2)}s</td>
        <td class="mono">${r.p95_wait_sec.toFixed(2)}s</td>
        <td class="mono">${(r.win_rate * 100).toFixed(1)}%</td>
        <td class="mono">+${r.mean_regret_sec.toFixed(2)}s</td>
      </tr>
    `
    )
    .join("");

  els.benchResultsArea.innerHTML = `
    <h4 style="margin:0 0 10px">${i18n.t("meanWaitChartTitle")} (${summary.num_runs} runs)</h4>
    <div class="bench-bars">${barsHtml}</div>
    <div class="table-scroll">
      <table class="results-table">
        <thead>
          <tr>
            <th>${i18n.t("colStrategy")}</th>
            <th>${i18n.t("colMeanWait")}</th>
            <th>${i18n.t("colP95")}</th>
            <th>${i18n.t("colWinRate")}</th>
            <th>${i18n.t("colMeanRegret")}</th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
  `;
}

function switchMode(newMode) {
  state.mode = newMode;
  els.tabBtns.forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.mode === newMode)
  );

  const isBench = newMode === "benchmark";
  els.canvasContainer.classList.toggle("hidden", isBench);
  els.benchmarkContainer.classList.toggle("hidden", !isBench);
  els.autoSimStrategyGroup.classList.toggle("hidden", newMode !== "autosim");
  els.resultsCard.classList.add("hidden");
  els.lockInBtn.classList.add("hidden");
  els.skipPlaybackBtn.classList.add("hidden");

  if (!isBench) {
    loadPreviewScenario();
  }
  updatePrimaryButtonText();
}

// Event Listeners
els.tabBtns.forEach((btn) =>
  btn.addEventListener("click", () => switchMode(btn.dataset.mode))
);

els.muteToggleBtn.addEventListener("click", () => {
  const muted = sfx.toggleMute();
  syncMuteUI(muted);
  if (!muted && (state.phase === "approaching" || state.phase === "playback")) {
    sfx.startAmbientHonks();
  }
});

if (els.soundToggle) {
  els.soundToggle.addEventListener("change", () => {
    const muted = sfx.setMuted(!els.soundToggle.checked);
    syncMuteUI(muted);
    if (!muted && (state.phase === "approaching" || state.phase === "playback")) {
      sfx.startAmbientHonks();
    }
  });
}

function buildShareUrl() {
  const cfg = readConfig();
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({
    seed: String(cfg.seed),
    lanes: String(cfg.num_lanes),
    closed: String(cfg.closed_lanes_count),
    occ: cfg.occlusion_enabled ? "1" : "0",
    cargo: String(cfg.cargo_ratio),
    load: String(cfg.traffic_load),
  }).toString();
  return { shareUrl: url.toString(), seed: cfg.seed };
}

function openShareModal() {
  const { shareUrl, seed } = buildShareUrl();
  const text = i18n.t("shareMessage", seed);
  window.history.replaceState({}, "", shareUrl);

  els.shareUrlInput.value = shareUrl;
  els.shareWhatsapp.href = `https://wa.me/?text=${encodeURIComponent(`${text}\n${shareUrl}`)}`;
  els.shareTelegram.href = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(text)}`;
  els.shareLinkedin.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  els.shareX.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;

  if (typeof navigator.share === "function") {
    els.shareNativeBtn.classList.remove("hidden");
  } else {
    els.shareNativeBtn.classList.add("hidden");
  }

  els.copyShareUrlBtn.textContent = i18n.t("copyLink");
  els.shareModal.classList.remove("hidden");
}

function closeShareModal() {
  els.shareModal.classList.add("hidden");
}

els.shareBtn.addEventListener("click", openShareModal);
els.closeShareModalBtn.addEventListener("click", closeShareModal);
els.shareModal.addEventListener("click", (e) => {
  if (e.target === els.shareModal) closeShareModal();
});

els.shareNativeBtn.addEventListener("click", async () => {
  const { shareUrl, seed } = buildShareUrl();
  try {
    await navigator.share({
      title: "WhichLane",
      text: i18n.t("shareMessage", seed),
      url: shareUrl,
    });
    closeShareModal();
  } catch {
    // User cancelled native share sheet
  }
});

els.copyShareUrlBtn.addEventListener("click", async () => {
  const { shareUrl, seed } = buildShareUrl();
  const copied = await copyTextReliable(shareUrl);
  if (copied) {
    els.copyShareUrlBtn.textContent = i18n.t("shareCopiedBtn");
    showToast(i18n.t("toastShared", seed), "success");
    setTimeout(() => {
      els.copyShareUrlBtn.textContent = i18n.t("copyLink");
    }, 2000);
  } else {
    els.shareUrlInput.focus();
    els.shareUrlInput.select();
    window.prompt(i18n.t("sharePrompt"), shareUrl);
  }
});

els.langToggleBtn.addEventListener("click", () => {
  i18n.toggle();
  i18n.applyToDom();
  updatePrimaryButtonText();
  updateHud();
  if (state.evaluation && state.phase === "finished") {
    renderRoundResults(state.evaluation, state.isAutoSimRun, state.autoSimStrategyName);
  }
});

els.primaryActionBtn.addEventListener("click", () => {
  if (state.mode === "autosim") {
    startAutoSim();
  } else {
    // Auto-rotate to a brand-new seed when clicking "Next Round (New Seed)" after finishing!
    const shouldRotate = state.phase === "finished";
    startGameRound(shouldRotate);
  }
});

els.lockInBtn.addEventListener("click", () => finishGameRound());
els.skipPlaybackBtn.addEventListener("click", () => completePlayback());

els.randomSeedBtn.addEventListener("click", () => {
  els.seedInput.value = String(generateFreshSeed());
  loadPreviewScenario();
});

els.runBenchBtn.addEventListener("click", handleRunBenchmark);

[
  els.seedInput,
  els.numLanesRange,
  els.closedLanesRange,
  els.randomClosureRange,
  els.trafficLoadRange,
  els.heavyRatioRange,
  els.cargoRatioRange,
  els.pCheckRange,
  els.switchPenaltyRange,
  els.alphaRange,
  els.occlusionToggle,
].forEach((input) => {
  input.addEventListener("input", () => {
    syncSliderLabels();
    if (state.mode !== "benchmark" && state.phase !== "approaching" && state.phase !== "playback") {
      loadPreviewScenario();
    }
  });
});

canvas.addEventListener("click", (e) => {
  if (!state.publicScenario) return;
  const idx = renderer.laneIndexFromClientX(e.clientX, state.publicScenario.lanes.length);
  if (idx >= 0) selectLane(idx);
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.shareModal.classList.contains("hidden")) {
    closeShareModal();
    return;
  }
  if (state.mode !== "game") return;
  if (document.activeElement && ["INPUT", "SELECT"].includes(document.activeElement.tagName)) {
    return;
  }

  if (e.key >= "1" && e.key <= "8") {
    selectLane(Number(e.key) - 1);
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    selectLane(state.playerLane - 1);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    selectLane(state.playerLane + 1);
  } else if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    if (state.phase === "approaching") {
      finishGameRound();
    } else if (state.phase === "playback") {
      completePlayback();
    } else {
      startGameRound(state.phase === "finished");
    }
  }
});

// Animation loop
function tick(now) {
  if (state.phase === "approaching") {
    const elapsed = now - state.approachStartTime;
    state.approachProgress = Math.min(1, elapsed / state.approachDurationMs);
    updateHud();
    if (state.approachProgress >= 1) {
      finishGameRound();
    }
  } else if (state.phase === "playback" && state.evaluation) {
    const elapsed = now - state.playbackStartTime;
    const frac = Math.min(1, elapsed / PLAYBACK_DURATION_MS);
    state.playbackTimeSec = frac * state.playbackMaxSec;

    // Trigger Male #2 voice ("יאללה סע אח שלי!" / "Come on buddy, let us move!") when stalled
    if (!state.checkSoundPlayed && state.playerLane >= 0) {
      const pLane = state.evaluation.lanes[state.playerLane];
      if (pLane && pLane.vehicles.some((v) => v.has_extended_check) && frac > 0.22) {
        state.checkSoundPlayed = true;
        sfx.playCheckAlert();
        triggerVoice("yalla");
      }
    }

    if (frac >= 1) {
      completePlayback();
    }
  }

  renderer.render(state, now);
  requestAnimationFrame(tick);
}

// Init
applyQueryParamsOnLoad();
syncSliderLabels();
i18n.applyToDom();
loadPreviewScenario();
requestAnimationFrame(tick);
