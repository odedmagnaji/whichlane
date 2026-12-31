/**
 * Vibrant Anime / Arcade Daylight Checkpoint 2D Canvas Renderer.
 * Inspired by sunny Israeli highway checkpoints:
 * - Sky blue & fluffy clouds + rolling golden hills + cypress trees on shoulders
 * - Wide metallic checkpoint canopy with bold LED lane boards & traffic lights
 * - Guard booths with cute anime guards peeking out + animated red/white boom gates
 * - Cute anime drivers visible inside windshields, comic "!!!" stall alerts,
 *   neutral cargo roof-racks, floating bot animal avatars, and Hebrew comic speech bubbles!
 */

const SEDAN_PALETTE = [
  { color: "#3b82f6", roof: "#93c5fd" },
  { color: "#ef4444", roof: "#fca5a5" },
  { color: "#10b981", roof: "#6ee7b7" },
  { color: "#a855f7", roof: "#d8b4fe" },
  { color: "#f8fafc", roof: "#e2e8f0" },
];

const VEHICLE_DIMS = {
  sedan: { w: 32, h: 46 },
  van: { w: 36, h: 54 },
  truck: { w: 40, h: 70 },
  bus: { w: 42, h: 80 },
};

const BOT_AVATARS = {
  GreedyCount: { emoji: "🦊", label: "Greedy" },
  RiskAwareEV: { emoji: "🐻", label: "RiskAware" },
  WeightedLoad: { emoji: "🐶", label: "Weighted" },
  Oracle: { emoji: "🦉", label: "Oracle" },
  Random: { emoji: "🎲", label: "Random" },
};

export class CheckpointRenderer {
  constructor(canvas, i18n) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.i18n = i18n;
    this.roadLeft = 78;
    this.roadRight = canvas.width - 78;
    this.canopyY = 64;
    this.boothY = 108;
    this.commitLineY = canvas.height - 148;
    this.approachBottomY = canvas.height - 46;
  }

  getLaneGeometry(numLanes) {
    const roadWidth = this.roadRight - this.roadLeft;
    const laneWidth = roadWidth / numLanes;
    return { roadWidth, laneWidth };
  }

  laneIndexFromClientX(clientX, numLanes) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const x = (clientX - rect.left) * scaleX;
    if (x < this.roadLeft || x > this.roadRight) return -1;
    const { laneWidth } = this.getLaneGeometry(numLanes);
    const idx = Math.floor((x - this.roadLeft) / laneWidth);
    return Math.max(0, Math.min(numLanes - 1, idx));
  }

  render(state, timestampMs = 0) {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    const scenario = state.publicScenario;
    if (!scenario) return;

    const lanes = scenario.lanes;
    const numLanes = lanes.length;
    const { roadWidth, laneWidth } = this.getLaneGeometry(numLanes);
    const pulse = (Math.sin(timestampMs / 210) + 1) / 2;
    const isPlayback = state.phase === "playback" && Boolean(state.evaluation);
    const isFinished = state.phase === "finished" && Boolean(state.evaluation);

    // 1. Sunny anime countryside shoulders (golden hills, grass, cute trees)
    this._drawSunnyScenery(ctx, width, height);

    // 2. Sunlit warm slate-gray asphalt roadbed
    ctx.fillStyle = "#5c6675";
    ctx.fillRect(this.roadLeft, 0, roadWidth, height);

    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      if (i % 2 === 0) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
        ctx.fillRect(lx, 0, laneWidth, height);
      }
      if (!lanes[i].is_closed) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
        ctx.fillRect(cx - 12, this.boothY, 5, height - this.boothY);
        ctx.fillRect(cx + 7, this.boothY, 5, height - this.boothY);
      }
    }

    // 3. Lane highlights, arrows, curbed islands, dashed lines & Commit Line
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const lane = lanes[i];

      if (state.playerLane === i && !lane.is_closed) {
        ctx.fillStyle =
          state.zone === "locked" && !isFinished
            ? "rgba(239, 68, 68, 0.16)"
            : "rgba(250, 204, 21, 0.16)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      if (isFinished && state.evaluation.oracle_lane === i) {
        ctx.fillStyle = "rgba(34, 197, 94, 0.22)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      if (!lane.is_closed) {
        this._drawRoadArrow(ctx, cx, height - 92);
      } else {
        const variant = (scenario.config.seed + i * 7) % 3;
        this._drawClosedLaneOverlay(ctx, lx, laneWidth, height, pulse, variant);
      }

      if (i < numLanes - 1) {
        const divX = lx + laneWidth;
        this._drawCurbedDivider(ctx, divX, this.boothY - 2, this.commitLineY, pulse);
        this._drawDashedApproachLine(ctx, divX, this.commitLineY + 24, height - 10);
      }
    }

    this._drawCommitLine(ctx, roadWidth, state.zone === "locked");
    this._drawOuterEdges(ctx, height);

    // 4. Vehicles & boom gates
    const gateStates = new Array(numLanes).fill("idle");
    const playerLaneTailY = { y: this.commitLineY - 26 };

    if (isPlayback) {
      this._renderPlaybackQueues(ctx, state, laneWidth, pulse, gateStates, playerLaneTailY);
    } else {
      this._renderStaticQueues(ctx, state, laneWidth, pulse, isFinished);
    }

    // 5. Player's sporty yellow-and-white anime hatchback
    let playerCarY = this.approachBottomY;
    if (state.playerLane >= 0 && state.playerLane < numLanes) {
      const targetX = this.roadLeft + state.playerLane * laneWidth + laneWidth / 2;
      if (state.playerVisualX === null) {
        state.playerVisualX = targetX;
      } else {
        state.playerVisualX += (targetX - state.playerVisualX) * 0.22;
      }

      if (isPlayback) {
        const gtLane = state.evaluation.lanes[state.playerLane];
        const done = state.playbackTimeSec >= gtLane.actual_wait_sec;
        if (done) {
          const exitT = Math.min(1, (state.playbackTimeSec - gtLane.actual_wait_sec) / 4.0);
          playerCarY = this.boothY + 14 - exitT * 115;
        } else {
          playerCarY = Math.min(this.commitLineY - 12, playerLaneTailY.y + 24);
        }
      } else {
        const progress = Math.max(0, Math.min(1, state.approachProgress));
        const endY = this.commitLineY - 26;
        playerCarY = this.approachBottomY - progress * (this.approachBottomY - endY);
      }

      if (playerCarY > -40) {
        this._drawPlayerCar(
          ctx,
          state.playerVisualX,
          playerCarY,
          state.zone === "locked" && !isPlayback && !isFinished,
          pulse
        );
      }
    }

    // 6. Boom gates, guard booths with cute anime guards, and metallic canopy
    this._drawBoomGatesAndBooths(ctx, lanes, laneWidth, gateStates);
    this._drawCanopy(ctx, lanes, laneWidth, state, isPlayback, isFinished, pulse);

    // 7. Floating Bot Avatars after round ends (just like the inspiration art!)
    if (isFinished && state.evaluation) {
      this._drawBotAvatars(ctx, state.evaluation, laneWidth);
    }

    // 8. Live 5x Playback Clock overlay
    if (isPlayback) {
      this._drawPlaybackClock(ctx, state.playbackTimeSec);
    }
  }

  _drawSunnyScenery(ctx, width, height) {
    // Cohesive top-down Mediterranean sunlit grass terrain (no sky strip on ground!)
    ctx.fillStyle = "#7cb342";
    ctx.fillRect(0, 0, width, height);

    // Subtle sunlit grass hills & soft patches on shoulders
    ctx.fillStyle = "#8bc34a";
    ctx.beginPath();
    ctx.ellipse(22, 140, 52, 130, 0.08, 0, Math.PI * 2);
    ctx.ellipse(26, 440, 55, 145, -0.08, 0, Math.PI * 2);
    ctx.ellipse(width - 22, 220, 54, 155, -0.08, 0, Math.PI * 2);
    ctx.ellipse(width - 26, 500, 52, 120, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Natural sandy-gravel highway shoulder strips hugging the road edges
    ctx.fillStyle = "#c8b998";
    ctx.fillRect(this.roadLeft - 18, 0, 18, height);
    ctx.fillRect(this.roadRight, 0, 18, height);

    // Cute anime olive/cypress trees along grassy shoulders
    const treePositions = [
      [30, 155],
      [26, 310],
      [34, 465],
      [width - 30, 185],
      [width - 26, 360],
      [width - 34, 510],
    ];
    for (const [tx, ty] of treePositions) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
      ctx.beginPath();
      ctx.ellipse(tx + 4, ty + 6, 15, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#2e7d32";
      ctx.strokeStyle = "#1b5e20";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#66bb6a";
      ctx.beginPath();
      ctx.arc(tx - 4, ty - 4, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawBotAvatars(ctx, evaluation, laneWidth) {
    // Group non-player strategies by chosen lane so badges stack cleanly
    const byLane = new Map();
    for (const s of evaluation.strategies) {
      if (!byLane.has(s.chosen_lane)) byLane.set(s.chosen_lane, []);
      byLane.get(s.chosen_lane).push(s.strategy);
    }

    for (const [laneIdx, strats] of byLane.entries()) {
      const cx = this.roadLeft + laneIdx * laneWidth + laneWidth / 2;
      let y = this.commitLineY - 12;
      for (const sName of strats) {
        const info = BOT_AVATARS[sName];
        if (!info) continue;
        const label = `${info.emoji} ${info.label}`;
        ctx.font = "700 11px Fredoka, Rubik, sans-serif";
        const tw = ctx.measureText(label).width + 16;

        ctx.fillStyle = sName === "Oracle" ? "#dcfce7" : "#ffffff";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, y - 18, tw, 22, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#0f172a";
        ctx.textAlign = "center";
        ctx.fillText(label, cx, y - 3.5);
        y -= 26;
      }
    }
  }

  _renderStaticQueues(ctx, state, laneWidth, pulse, isFinished) {
    const lanes = state.publicScenario.lanes;
    const revealedLanes = isFinished ? state.evaluation.lanes : null;

    for (let i = 0; i < lanes.length; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const pubLane = lanes[i];
      if (pubLane.is_closed) continue;

      const vehicles = revealedLanes ? revealedLanes[i].vehicles : pubLane.visible_vehicles;
      const startY = this.boothY + 32;
      const maxQueueY = this.commitLineY - 22;

      let cursorY = startY;
      if (!revealedLanes && pubLane.has_occlusion) {
        this._drawOcclusionCloud(ctx, cx, cursorY + 18, laneWidth - 20);
        cursorY += 50;
      }

      const totalRawH = vehicles.reduce(
        (acc, v) => acc + (VEHICLE_DIMS[v.category]?.h || 46) + 8,
        0
      );
      const availH = Math.max(110, maxQueueY - cursorY);
      const scale = totalRawH > availH ? Math.max(0.55, availH / totalRawH) : 1.0;

      for (let idx = 0; idx < vehicles.length; idx++) {
        const v = vehicles[idx];
        const dims = VEHICLE_DIMS[v.category] || VEHICLE_DIMS.sedan;
        const vw = Math.min(laneWidth - 20, dims.w * scale);
        const vh = dims.h * scale;
        const isChecked = Boolean(revealedLanes && v.has_extended_check);
        this._drawVehicle(
          ctx,
          cx,
          cursorY + vh / 2,
          vw,
          vh,
          v,
          isChecked,
          isChecked ? v.extended_check_sec : 0,
          0,
          pulse
        );
        cursorY += vh + 8 * scale;
      }
    }
  }

  _renderPlaybackQueues(ctx, state, laneWidth, pulse, gateStates, playerLaneTailY) {
    const gtLanes = state.evaluation.lanes;
    const t = state.playbackTimeSec;

    for (let i = 0; i < gtLanes.length; i++) {
      const lane = gtLanes[i];
      if (lane.is_closed) continue;

      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const startY = this.boothY + 32;
      const maxQueueY = this.commitLineY - 22;

      let cumTime = 0;
      const remaining = [];
      let frontProgress = 0;
      let frontInCheck = false;

      for (const v of lane.vehicles) {
        const dur = v.total_service_sec / lane.mu;
        const endT = cumTime + dur;
        if (t < endT) {
          if (remaining.length === 0) {
            const elapsedInVehicle = Math.max(0, t - cumTime);
            frontProgress = Math.min(1, elapsedInVehicle / Math.max(0.1, dur));
            const baseDur = v.base_service_sec / lane.mu;
            frontInCheck = v.has_extended_check && elapsedInVehicle >= baseDur * 0.7;
          }
          remaining.push(v);
        }
        cumTime = endT;
      }

      if (remaining.length === 0) {
        gateStates[i] = "done";
        if (i === state.playerLane) playerLaneTailY.y = startY;
        continue;
      }

      gateStates[i] = frontInCheck ? "check" : "open";

      const totalRawH = remaining.reduce(
        (acc, v) => acc + (VEHICLE_DIMS[v.category]?.h || 46) + 8,
        0
      );
      const availH = Math.max(110, maxQueueY - startY);
      const scale = totalRawH > availH ? Math.max(0.55, availH / totalRawH) : 1.0;

      let cursorY = startY - frontProgress * 12;

      for (let idx = 0; idx < remaining.length; idx++) {
        const v = remaining[idx];
        const dims = VEHICLE_DIMS[v.category] || VEHICLE_DIMS.sedan;
        const vw = Math.min(laneWidth - 20, dims.w * scale);
        const vh = dims.h * scale;
        const isFront = idx === 0;
        const showCheck = isFront && frontInCheck;

        this._drawVehicle(
          ctx,
          cx,
          cursorY + vh / 2,
          vw,
          vh,
          v,
          showCheck,
          showCheck ? v.extended_check_sec : 0,
          isFront ? frontProgress : 0,
          pulse
        );
        cursorY += vh + 8 * scale;
      }

      if (i === state.playerLane) playerLaneTailY.y = cursorY;
    }
  }

  _drawBoomGatesAndBooths(ctx, lanes, laneWidth, gateStates) {
    const numLanes = lanes.length;

    // Anime Guard Booths with little guards peeking through glass
    for (let i = 0; i < numLanes - 1; i++) {
      const divX = this.roadLeft + (i + 1) * laneWidth;
      ctx.fillStyle = "#e2e8f0";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(divX - 11, this.boothY - 6, 22, 24, 5);
      ctx.fill();
      ctx.stroke();

      // Glass window
      ctx.fillStyle = "#bae6fd";
      ctx.fillRect(divX - 7, this.boothY - 2, 14, 11);

      // Cute mini guard head & cap inside booth
      ctx.fillStyle = "#fed7aa";
      ctx.beginPath();
      ctx.arc(divX, this.boothY + 5, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1e3a8a";
      ctx.fillRect(divX - 4, this.boothY + 0.5, 8, 2.5);
    }

    // Boom gates across each open lane
    for (let i = 0; i < numLanes; i++) {
      if (lanes[i].is_closed) continue;
      const lx = this.roadLeft + i * laneWidth;
      const gateY = this.boothY + 14;
      const gs = gateStates[i];
      const isUp = gs === "done";

      ctx.save();
      ctx.translate(lx + 12, gateY);
      if (isUp) ctx.rotate(-0.98);
      const armLen = laneWidth - 24;
      ctx.fillStyle = gs === "check" ? "#ef4444" : isUp ? "#22c55e" : "#ffffff";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.4;
      ctx.fillRect(0, -2.5, armLen, 5);
      ctx.strokeRect(0, -2.5, armLen, 5);
      if (!isUp) {
        ctx.fillStyle = "#ef4444";
        for (let sx = 6; sx < armLen - 6; sx += 14) {
          ctx.fillRect(sx, -2, 6, 4);
        }
      }
      ctx.restore();
    }
  }

  _drawPlaybackClock(ctx, timeSec) {
    const label = `5x SIM · ${timeSec.toFixed(1)}s`;
    ctx.save();
    ctx.fillStyle = "#fef08a";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(this.roadRight - 134, 24, 126, 28, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = "800 12px Fredoka, Rubik, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, this.roadRight - 71, 42);
    ctx.restore();
  }

  _drawCommitLine(ctx, roadWidth, isLocked) {
    ctx.save();
    const y = this.commitLineY + 14;
    ctx.strokeStyle = isLocked ? "#ef4444" : "#fef08a";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(this.roadLeft + 6, y);
    ctx.lineTo(this.roadRight - 6, y);
    ctx.stroke();
    ctx.setLineDash([]);

    const label = this.i18n.t("canvasCommitLine");
    ctx.font = "700 10.5px Fredoka, Rubik, sans-serif";
    const tw = ctx.measureText(label).width + 20;
    const cx = this.roadLeft + roadWidth / 2;
    ctx.fillStyle = isLocked ? "#dc2626" : "#0f172a";
    ctx.strokeStyle = isLocked ? "#fef2f2" : "#facc15";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, y - 10, tw, 20, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(label, cx, y + 3.5);
    ctx.restore();
  }

  _drawDashedApproachLine(ctx, x, topY, bottomY) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([13, 13]);
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x, bottomY);
    ctx.stroke();
    ctx.restore();
  }

  _drawRoadArrow(ctx, cx, y) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.beginPath();
    ctx.moveTo(cx, y - 20);
    ctx.lineTo(cx + 12, y - 4);
    ctx.lineTo(cx + 5, y - 4);
    ctx.lineTo(cx + 5, y + 16);
    ctx.lineTo(cx - 5, y + 16);
    ctx.lineTo(cx - 5, y - 4);
    ctx.lineTo(cx - 12, y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawCurbedDivider(ctx, x, topY, bottomY, pulse) {
    const curbW = 8;
    const segH = 15;
    for (let y = topY, idx = 0; y < bottomY; y += segH, idx++) {
      ctx.fillStyle = idx % 2 === 0 ? "#f8fafc" : "#1e293b";
      ctx.fillRect(x - curbW / 2, y, curbW, Math.min(segH, bottomY - y));
    }

    const noseY = bottomY + 1;
    ctx.fillStyle = "#ea580c";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x - 10, noseY, 20, 13, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 6, noseY + 5, 12, 3);

    ctx.fillStyle = `rgba(250, 204, 21, ${0.45 + 0.55 * pulse})`;
    ctx.beginPath();
    ctx.arc(x, noseY + 6.5, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawOuterEdges(ctx, height) {
    ctx.fillStyle = "#facc15";
    ctx.fillRect(this.roadLeft - 5, 0, 5, height);
    ctx.fillRect(this.roadRight, 0, 5, height);

    for (let y = 155; y < height - 55; y += 54) {
      ctx.fillStyle = "#fde047";
      ctx.strokeStyle = "#854d0e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(this.roadRight + 16, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  _drawClosedLaneOverlay(ctx, lx, laneWidth, height, pulse, variant = 0) {
    const cx = lx + laneWidth / 2;

    // Subtle red hazard lane tint + diagonal caution stripes near the booth
    ctx.fillStyle = "rgba(239, 68, 68, 0.14)";
    ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);

    const sceneY = this.commitLineY - 58;

    // Helper: small orange traffic cone
    const drawCone = (x, y) => {
      ctx.fillStyle = "#f97316";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    };

    if (variant === 0) {
      // Variant 0: Sideways stalled bus blocking the lane with engine smoke & cones
      ctx.save();
      ctx.translate(cx, sceneY);
      ctx.rotate(-0.28);
      const bw = Math.min(laneWidth - 14, 78);
      const bh = 32;
      ctx.fillStyle = "rgba(15, 23, 42, 0.3)";
      ctx.beginPath();
      ctx.roundRect(-bw / 2 + 3, -bh / 2 + 4, bw, bh, 7);
      ctx.fill();

      ctx.fillStyle = "#14b8a6";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 7);
      ctx.fill();
      ctx.stroke();

      // Bus roof stripe & AC unit
      ctx.fillStyle = "#99f6e4";
      ctx.fillRect(-bw / 2 + 6, -bh / 2 + 5, bw - 12, bh - 10);
      ctx.fillStyle = "#0f766e";
      ctx.fillRect(-10, -7, 20, 14);

      // Flashing hazard blinkers on corners
      ctx.fillStyle = `rgba(250, 204, 21, ${0.35 + 0.65 * pulse})`;
      ctx.beginPath();
      ctx.arc(-bw / 2 + 3, -bh / 2 + 3, 4, 0, Math.PI * 2);
      ctx.arc(bw / 2 - 3, bh / 2 - 3, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Cartoon engine smoke puffs
      ctx.fillStyle = `rgba(241, 245, 249, ${0.45 + 0.3 * pulse})`;
      ctx.beginPath();
      ctx.arc(cx + 18, sceneY - 22 - pulse * 5, 7, 0, Math.PI * 2);
      ctx.arc(cx + 26, sceneY - 30 - pulse * 7, 5, 0, Math.PI * 2);
      ctx.fill();

      drawCone(cx - laneWidth * 0.28, sceneY + 34);
      drawCone(cx, sceneY + 38);
      drawCone(cx + laneWidth * 0.28, sceneY + 34);
    } else if (variant === 1) {
      // Variant 1: Minor anime fender-bender crash blocking the lane
      const drawBumpedCar = (x, y, angle, bodyCol, roofCol) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.fillStyle = bodyCol;
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-14, -21, 28, 42, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = roofCol;
        ctx.beginPath();
        ctx.roundRect(-10, -8, 20, 18, 4);
        ctx.fill();
        ctx.fillStyle = "#7dd3fc";
        ctx.fillRect(-10, -16, 20, 6);
        // Hazard blinkers
        ctx.fillStyle = `rgba(250, 204, 21, ${0.3 + 0.7 * pulse})`;
        ctx.beginPath();
        ctx.arc(-10, 19, 3.5, 0, Math.PI * 2);
        ctx.arc(10, 19, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawBumpedCar(cx - 12, sceneY - 12, 0.42, "#ef4444", "#fca5a5");
      drawBumpedCar(cx + 13, sceneY + 10, -0.52, "#3b82f6", "#93c5fd");

      // Comic starburst impact mark
      ctx.save();
      ctx.translate(cx, sceneY - 1);
      ctx.fillStyle = `rgba(250, 204, 21, ${0.8 + 0.2 * pulse})`;
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 === 0 ? 13 : 6;
        const a = (k * Math.PI) / 5;
        if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawCone(cx - laneWidth * 0.28, sceneY + 42);
      drawCone(cx + laneWidth * 0.28, sceneY + 42);
    } else {
      // Variant 2: Staggered orange/white roadblock barriers + beacons + cones
      const bw = laneWidth - 22;
      const bx = lx + 11;
      for (const offset of [-18, 12]) {
        const by = sceneY + offset;
        ctx.fillStyle = "#ea580c";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 18, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        for (let sx = bx + 7; sx < bx + bw - 9; sx += 15) {
          ctx.fillRect(sx, by + 5, 7, 8);
        }
      }
      ctx.fillStyle = `rgba(250, 204, 21, ${0.4 + 0.6 * pulse})`;
      ctx.beginPath();
      ctx.arc(bx + 12, sceneY - 22, 5, 0, Math.PI * 2);
      ctx.arc(bx + bw - 12, sceneY - 22, 5, 0, Math.PI * 2);
      ctx.fill();

      drawCone(cx - laneWidth * 0.26, sceneY + 44);
      drawCone(cx, sceneY + 47);
      drawCone(cx + laneWidth * 0.26, sceneY + 44);
    }

    // Compact dark-red pill label underneath the scene
    ctx.fillStyle = "rgba(153, 27, 27, 0.9)";
    ctx.strokeStyle = "#fef2f2";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 34, this.commitLineY - 4, 68, 19, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 10px Fredoka, Rubik, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.i18n.t("canvasClosed"), cx, this.commitLineY + 9);
  }

  _drawOcclusionCloud(ctx, cx, cy, maxW) {
    // Sleek translucent blind-spot mist (no plain white rectangle!)
    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, maxW * 0.65);
    grad.addColorStop(0, "rgba(15, 23, 42, 0.72)");
    grad.addColorStop(0.7, "rgba(30, 41, 59, 0.45)");
    grad.addColorStop(1, "rgba(30, 41, 59, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, maxW * 0.56, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft stylized fog wisps
    ctx.fillStyle = "rgba(226, 232, 240, 0.22)";
    ctx.beginPath();
    ctx.arc(cx - maxW * 0.22, cy - 4, 11, 0, Math.PI * 2);
    ctx.arc(cx + maxW * 0.18, cy + 3, 12, 0, Math.PI * 2);
    ctx.arc(cx, cy - 6, 13, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dark pill with subtle blind-spot icon
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 34, cy - 10, 68, 20, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.font = "800 10px Fredoka, Rubik, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`👁‍🗨 ${this.i18n.t("canvasHidden")}`, cx, cy + 3.5);
    ctx.restore();
  }

  _colorForVehicle(v) {
    if (v.category === "van") return { color: "#f8fafc", roof: "#e2e8f0" };
    if (v.category === "truck") return { color: "#fb923c", roof: "#fed7aa" };
    if (v.category === "bus") return { color: "#14b8a6", roof: "#99f6e4" };
    // Deterministic bright anime car color based on vehicle id
    let hash = 0;
    for (let i = 0; i < v.id.length; i++) hash = (hash * 31 + v.id.charCodeAt(i)) % 997;
    return SEDAN_PALETTE[hash % SEDAN_PALETTE.length];
  }

  _drawVehicle(ctx, cx, cy, w, h, v, isChecked, checkSec, progress, pulse) {
    const x = cx - w / 2;
    const y = cy - h / 2;
    const spec = this._colorForVehicle(v);

    // Crisp cartoon shadow
    ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 4, w, h, 8);
    ctx.fill();

    // Side mirrors
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.4;
    ctx.fillRect(x - 3, y + h * 0.24, 3, 5);
    ctx.fillRect(x + w, y + h * 0.24, 3, 5);

    // Main body with crisp anime ink outline
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    if (v.category === "truck") {
      // Cargo bed + cab + cute driver
      ctx.fillStyle = "#fef3c7";
      ctx.beginPath();
      ctx.roundRect(x + 3, y + h * 0.3, w - 6, h * 0.65, 4);
      ctx.fill();
      ctx.strokeRect(x + 3, y + h * 0.3, w - 6, h * 0.65);

      ctx.fillStyle = "#7dd3fc";
      ctx.fillRect(x + 4, y + h * 0.1, w - 8, 9);
      this._drawMiniDriver(ctx, cx - 4, y + h * 0.15, "#1e293b");
    } else if (v.category === "bus") {
      // Colorful city bus roof + AC pods + windshield
      ctx.fillStyle = spec.roof;
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 6, w - 6, h - 12, 5);
      ctx.fill();
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(x + 3, y + h * 0.45, w - 6, 4);
      ctx.fillStyle = "#0f766e";
      ctx.fillRect(cx - 8, y + h * 0.25, 16, 10);
      ctx.fillRect(cx - 8, y + h * 0.6, 16, 10);
      ctx.fillStyle = "#7dd3fc";
      ctx.fillRect(x + 4, y + 4, w - 8, 8);
      this._drawMiniDriver(ctx, cx - 5, y + 8, "#0f172a");
    } else {
      // Sedan / Van cabin, blue-tinted windshield & cute anime driver inside!
      ctx.fillStyle = spec.roof;
      ctx.beginPath();
      ctx.roundRect(x + 4, y + h * 0.28, w - 8, h * 0.46, 5);
      ctx.fill();

      ctx.fillStyle = "#7dd3fc";
      ctx.fillRect(x + 4.5, y + h * 0.13, w - 9, Math.max(7, h * 0.16));
      this._drawMiniDriver(ctx, cx - 3, y + h * 0.2, "#334155");

      // Neutral Commercial Cargo / Loaded Roof-Rack
      if (v.is_cargo) {
        ctx.fillStyle = "#b45309";
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(x + 5, y + h * 0.34, w - 10, h * 0.36, 4);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x + 5, y + h * 0.52);
        ctx.lineTo(x + w - 5, y + h * 0.52);
        ctx.stroke();

        ctx.strokeStyle = `rgba(245, 158, 11, ${0.6 + 0.4 * pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x - 2, y - 2, w + 4, h + 4, 9);
        ctx.stroke();
      }
    }

    // Brake lights
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 4, y + h - 4, 6, 3);
    ctx.fillRect(x + w - 10, y + h - 4, 6, 3);

    // Service progress bar during 5x playback
    if (progress > 0 && progress < 1) {
      const bw = w + 8;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(cx - bw / 2, y - 8, bw, 5);
      ctx.fillStyle = isChecked ? "#ef4444" : "#22c55e";
      ctx.fillRect(cx - bw / 2 + 1, y - 7, (bw - 2) * progress, 3);
    }

    // Comic "!!!" + CHECK badge
    if (isChecked) {
      const txt =
        checkSec > 0
          ? `!!! ${this.i18n.t("canvasCheck")} +${Math.round(checkSec)}s`
          : `!!! ${this.i18n.t("canvasCheck")}`;
      ctx.font = "800 10px Fredoka, Rubik, sans-serif";
      const tw = Math.max(60, ctx.measureText(txt).width + 14);
      ctx.fillStyle = `rgba(220, 38, 38, ${0.88 + 0.12 * pulse})`;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(cx - tw / 2, cy - 10, tw, 20, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.fillText(txt, cx, cy + 3.5);
    }
  }

  _drawMiniDriver(ctx, x, y, hairColor) {
    // Cute tiny anime head peeking through the windshield
    ctx.fillStyle = "#fed7aa";
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(x, y - 1.2, 3.2, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  _drawPlayerCar(ctx, cx, cy, isLocked, pulse) {
    const w = 34;
    const h = 50;
    const x = cx - w / 2;
    const y = cy - h / 2;

    // Cute exhaust puffs
    ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + 0.25 * pulse})`;
    ctx.beginPath();
    ctx.arc(cx - 8, y + h + 6, 4 + pulse * 2, 0, Math.PI * 2);
    ctx.arc(cx + 8, y + h + 8, 3 + pulse * 2, 0, Math.PI * 2);
    ctx.fill();

    // Status aura ring
    ctx.strokeStyle = isLocked
      ? `rgba(239, 68, 68, ${0.7 + 0.3 * pulse})`
      : `rgba(34, 197, 94, ${0.65 + 0.35 * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x - 5, y - 5, w + 10, h + 10, 12);
    ctx.stroke();

    // Sporty yellow-and-white hatchback (just like the inspiration image!)
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 9);
    ctx.fill();
    ctx.stroke();

    // White sporty roof
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(x + 5, y + 14, w - 10, 22, 5);
    ctx.fill();

    // Windshield + smiling driver
    ctx.fillStyle = "#7dd3fc";
    ctx.fillRect(x + 5, y + 7, w - 10, 8);
    this._drawMiniDriver(ctx, cx - 3, y + 11, "#1e293b");

    // YOU badge
    ctx.fillStyle = "#0f172a";
    ctx.font = "800 9.5px Fredoka, Rubik, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.i18n.t("canvasYou"), cx, cy + 5);
  }

  _drawCanopy(ctx, lanes, laneWidth, state, isPlayback, isFinished, pulse) {
    const numLanes = lanes.length;

    // Wide bright steel anime checkpoint canopy with crisp dark border
    const grad = ctx.createLinearGradient(0, 18, 0, this.boothY);
    grad.addColorStop(0, "#e2e8f0");
    grad.addColorStop(0.5, "#94a3b8");
    grad.addColorStop(1, "#475569");
    ctx.fillStyle = grad;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(this.roadLeft - 16, 18, this.roadRight - this.roadLeft + 32, 78, 10);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const lane = lanes[i];

      // Blue/Red Lane Number Pill at top of canopy
      ctx.fillStyle = lane.is_closed ? "#dc2626" : "#2563eb";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 16, 11, 32, 22, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "800 13px Fredoka, Rubik, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${i + 1}`, cx, 27);

      // LED digital board on canopy
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 32, 40, 64, 46, 7);
      ctx.fill();
      ctx.stroke();

      if (lane.is_closed) {
        ctx.fillStyle = `rgba(239, 68, 68, ${0.75 + 0.25 * pulse})`;
        ctx.font = "800 16px Fredoka, sans-serif";
        ctx.fillText("✕", cx, 62);
        ctx.fillStyle = "#fca5a5";
        ctx.font = "700 9.5px Fredoka, Rubik, sans-serif";
        ctx.fillText(this.i18n.t("canvasClosed"), cx, 78);
      } else {
        ctx.fillStyle = "#4ade80";
        ctx.font = "800 14px Fredoka, sans-serif";
        ctx.fillText("▼", cx, 59);
        ctx.fillStyle = "#bae6fd";
        ctx.font = "700 11px Fredoka, sans-serif";
        ctx.fillText(`μ=${lane.mu.toFixed(2)}`, cx, 78);
      }

      // Live timer during playback OR final revealed wait time when finished
      if ((isPlayback || isFinished) && !lane.is_closed && state.evaluation) {
        const gtLane = state.evaluation.lanes[i];
        const isDone = isFinished || state.playbackTimeSec >= gtLane.actual_wait_sec;
        const displaySec = isDone ? gtLane.actual_wait_sec : state.playbackTimeSec;
        const isOracle = isFinished && state.evaluation.oracle_lane === i;

        ctx.fillStyle = isOracle ? "#16a34a" : isDone ? "#0284c7" : "#0f172a";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(cx - 30, this.boothY + 2, 60, 21, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = "800 11px Fredoka, Rubik, sans-serif";
        ctx.fillText(`${displaySec.toFixed(1)}s`, cx, this.boothY + 16);
      }
    }
  }
}
