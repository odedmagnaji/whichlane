/**
 * High-craft stylized night-checkpoint 2D Canvas renderer with live 5x queue-drain playback.
 * Features:
 * - Wide metallic canopy with warm floodlight cones & guard booths with lit windows
 * - Animated boom gates per lane (lift green on pass, stay down red on CHECK!)
 * - Black-and-white curbed islands, dashed approach lines, painted Commit Line (30m)
 * - Commercial Cargo / Loaded Roof-Rack neutral visual markers (elevated check risk)
 * - Smooth 5x fast-forward queue draining animation so you watch lanes race in real time
 */

const VEHICLE_STYLES = {
  sedan: { w: 28, h: 42, color: "#60a5fa", roof: "#93c5fd" },
  van: { w: 32, h: 50, color: "#a78bfa", roof: "#c4b5fd" },
  truck: { w: 36, h: 68, color: "#f97316", roof: "#fdba74" },
  bus: { w: 38, h: 78, color: "#eab308", roof: "#fef08a" },
};

export class CheckpointRenderer {
  constructor(canvas, i18n) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.i18n = i18n;
    this.roadLeft = 58;
    this.roadRight = canvas.width - 58;
    this.canopyY = 64;
    this.boothY = 104;
    this.commitLineY = canvas.height - 150;
    this.approachBottomY = canvas.height - 44;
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
    const pulse = (Math.sin(timestampMs / 220) + 1) / 2;
    const isPlayback = state.phase === "playback" && Boolean(state.evaluation);
    const isFinished = state.phase === "finished" && Boolean(state.evaluation);

    // 1. Matte dark night shoulder & asphalt roadbed
    ctx.fillStyle = "#0a0d13";
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#1b212c";
    ctx.fillRect(this.roadLeft, 0, roadWidth, height);

    // Subtle tire wear tracks in each open lane
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      if (i % 2 === 0) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.015)";
        ctx.fillRect(lx, 0, laneWidth, height);
      }
      if (!lanes[i].is_closed) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
        ctx.fillRect(cx - 11, this.boothY, 4, height - this.boothY);
        ctx.fillRect(cx + 7, this.boothY, 4, height - this.boothY);
      }
    }

    // Warm overhead floodlight glow beneath canopy
    const glow = ctx.createRadialGradient(
      width / 2,
      this.canopyY + 32,
      28,
      width / 2,
      this.canopyY + 70,
      roadWidth * 0.62
    );
    glow.addColorStop(0, "rgba(251, 191, 36, 0.22)");
    glow.addColorStop(0.55, "rgba(245, 158, 11, 0.06)");
    glow.addColorStop(1, "rgba(27, 33, 44, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(this.roadLeft, 0, roadWidth, 350);

    // 2. Lane highlights, arrows, curbed islands & dashed approach lines
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const lane = lanes[i];

      if (state.playerLane === i && !lane.is_closed) {
        ctx.fillStyle =
          state.zone === "locked" && !isFinished
            ? "rgba(239, 68, 68, 0.09)"
            : "rgba(56, 189, 248, 0.1)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      if (isFinished && state.evaluation.oracle_lane === i) {
        ctx.fillStyle = "rgba(16, 185, 129, 0.15)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      if (!lane.is_closed) {
        this._drawRoadArrow(ctx, cx, height - 90);
      } else {
        this._drawClosedLaneOverlay(ctx, lx, laneWidth, height, pulse);
      }

      if (i < numLanes - 1) {
        const divX = lx + laneWidth;
        this._drawCurbedDivider(ctx, divX, this.boothY - 2, this.commitLineY, pulse);
        this._drawDashedApproachLine(ctx, divX, this.commitLineY + 24, height - 10);
      }
    }

    this._drawCommitLine(ctx, roadWidth, state.zone === "locked");
    this._drawOuterEdges(ctx, height);

    // 3. Vehicles & live boom gate state
    const gateStates = new Array(numLanes).fill("idle"); // "idle" | "open" | "check" | "done"
    const playerLaneTailY = { y: this.commitLineY - 26 };

    if (isPlayback) {
      this._renderPlaybackQueues(ctx, state, laneWidth, pulse, gateStates, playerLaneTailY);
    } else {
      this._renderStaticQueues(ctx, state, laneWidth, pulse, isFinished);
    }

    // 4. Player's car
    if (state.playerLane >= 0 && state.playerLane < numLanes) {
      const targetX = this.roadLeft + state.playerLane * laneWidth + laneWidth / 2;
      if (state.playerVisualX === null) {
        state.playerVisualX = targetX;
      } else {
        state.playerVisualX += (targetX - state.playerVisualX) * 0.22;
      }

      let playerY;
      if (isPlayback) {
        const gtLane = state.evaluation.lanes[state.playerLane];
        const done = state.playbackTimeSec >= gtLane.actual_wait_sec;
        if (done) {
          const exitT = Math.min(1, (state.playbackTimeSec - gtLane.actual_wait_sec) / 4.0);
          playerY = this.boothY + 12 - exitT * 110;
        } else {
          playerY = Math.min(this.commitLineY - 14, playerLaneTailY.y + 24);
        }
      } else {
        const progress = Math.max(0, Math.min(1, state.approachProgress));
        const endY = this.commitLineY - 26;
        playerY = this.approachBottomY - progress * (this.approachBottomY - endY);
      }

      if (playerY > -40) {
        this._drawPlayerCar(
          ctx,
          state.playerVisualX,
          playerY,
          state.zone === "locked" && !isPlayback && !isFinished,
          pulse
        );
      }
    }

    // 5. Boom gates, guard booths & overhead metallic canopy
    this._drawBoomGatesAndBooths(ctx, lanes, laneWidth, gateStates);
    this._drawCanopy(ctx, lanes, laneWidth, state, isPlayback, isFinished, pulse);

    // 6. Live 5x Playback Clock overlay
    if (isPlayback) {
      this._drawPlaybackClock(ctx, state.playbackTimeSec);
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
      const startY = this.boothY + 30;
      const maxQueueY = this.commitLineY - 22;

      let cursorY = startY;
      if (!revealedLanes && pubLane.has_occlusion) {
        this._drawOcclusionCloud(ctx, cx, cursorY + 18, laneWidth - 20);
        cursorY += 50;
      }

      const totalRawH = vehicles.reduce(
        (acc, v) => acc + (VEHICLE_STYLES[v.category]?.h || 42) + 8,
        0
      );
      const availH = Math.max(110, maxQueueY - cursorY);
      const scale = totalRawH > availH ? Math.max(0.55, availH / totalRawH) : 1.0;

      for (const v of vehicles) {
        const spec = VEHICLE_STYLES[v.category] || VEHICLE_STYLES.sedan;
        const vw = Math.min(laneWidth - 22, spec.w * scale);
        const vh = spec.h * scale;
        const isChecked = Boolean(revealedLanes && v.has_extended_check);
        this._drawVehicle(
          ctx,
          cx,
          cursorY + vh / 2,
          vw,
          vh,
          v.category,
          Boolean(v.is_cargo),
          spec,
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
      const startY = this.boothY + 30;
      const maxQueueY = this.commitLineY - 22;

      // Determine remaining vehicles & front vehicle service progress at time t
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
        if (i === state.playerLane) {
          playerLaneTailY.y = startY;
        }
        continue;
      }

      gateStates[i] = frontInCheck ? "check" : "open";

      const totalRawH = remaining.reduce(
        (acc, v) => acc + (VEHICLE_STYLES[v.category]?.h || 42) + 8,
        0
      );
      const availH = Math.max(110, maxQueueY - startY);
      const scale = totalRawH > availH ? Math.max(0.55, availH / totalRawH) : 1.0;

      // Smooth upward glide as front vehicle finishes
      let cursorY = startY - frontProgress * 12;

      for (let idx = 0; idx < remaining.length; idx++) {
        const v = remaining[idx];
        const spec = VEHICLE_STYLES[v.category] || VEHICLE_STYLES.sedan;
        const vw = Math.min(laneWidth - 22, spec.w * scale);
        const vh = spec.h * scale;
        const isFront = idx === 0;
        const showCheck = isFront && frontInCheck;

        this._drawVehicle(
          ctx,
          cx,
          cursorY + vh / 2,
          vw,
          vh,
          v.category,
          Boolean(v.is_cargo),
          spec,
          showCheck,
          showCheck ? v.extended_check_sec : 0,
          isFront ? frontProgress : 0,
          pulse
        );
        cursorY += vh + 8 * scale;
      }

      if (i === state.playerLane) {
        playerLaneTailY.y = cursorY;
      }
    }
  }

  _drawBoomGatesAndBooths(ctx, lanes, laneWidth, gateStates) {
    const numLanes = lanes.length;

    // Guard booths positioned on the curbed islands under the canopy
    for (let i = 0; i < numLanes - 1; i++) {
      const divX = this.roadLeft + (i + 1) * laneWidth;
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.roundRect(divX - 9, this.boothY - 6, 18, 22, 4);
      ctx.fill();
      // Warm lit booth window
      ctx.fillStyle = "rgba(253, 224, 71, 0.72)";
      ctx.fillRect(divX - 5, this.boothY - 2, 10, 8);
    }

    // Boom gate arms across each open lane
    for (let i = 0; i < numLanes; i++) {
      if (lanes[i].is_closed) continue;
      const lx = this.roadLeft + i * laneWidth;
      const gateY = this.boothY + 12;
      const gs = gateStates[i];
      const isUp = gs === "done";

      ctx.save();
      ctx.translate(lx + 10, gateY);
      if (isUp) {
        ctx.rotate(-0.95); // lifted open
      }
      const armLen = laneWidth - 22;
      ctx.fillStyle = gs === "check" ? "#ef4444" : isUp ? "#10b981" : "#f8fafc";
      ctx.fillRect(0, -2, armLen, 4);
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
    const label = `5x SIM  ${timeSec.toFixed(1)}s`;
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(this.roadRight - 126, 26, 118, 26, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fcd34d";
    ctx.font = "700 11.5px JetBrains Mono, monospace";
    ctx.textAlign = "center";
    ctx.fillText(label, this.roadRight - 67, 43);
    ctx.restore();
  }

  _drawCommitLine(ctx, roadWidth, isLocked) {
    ctx.save();
    const y = this.commitLineY + 14;
    ctx.strokeStyle = isLocked ? "rgba(239, 68, 68, 0.78)" : "rgba(245, 158, 11, 0.65)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(this.roadLeft + 6, y);
    ctx.lineTo(this.roadRight - 6, y);
    ctx.stroke();
    ctx.setLineDash([]);

    const label = this.i18n.t("canvasCommitLine");
    ctx.font = "700 10px Space Grotesk, Heebo, sans-serif";
    const tw = ctx.measureText(label).width + 18;
    const cx = this.roadLeft + roadWidth / 2;
    ctx.fillStyle = isLocked ? "rgba(127, 29, 29, 0.92)" : "rgba(15, 23, 42, 0.9)";
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, y - 9, tw, 18, 5);
    ctx.fill();

    ctx.fillStyle = isLocked ? "#fecaca" : "#fde68a";
    ctx.textAlign = "center";
    ctx.fillText(label, cx, y + 3.5);
    ctx.restore();
  }

  _drawDashedApproachLine(ctx, x, topY, bottomY) {
    ctx.save();
    ctx.strokeStyle = "rgba(226, 232, 240, 0.25)";
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 14]);
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x, bottomY);
    ctx.stroke();
    ctx.restore();
  }

  _drawRoadArrow(ctx, cx, y) {
    ctx.save();
    ctx.fillStyle = "rgba(226, 232, 240, 0.16)";
    ctx.beginPath();
    ctx.moveTo(cx, y - 20);
    ctx.lineTo(cx + 11, y - 4);
    ctx.lineTo(cx + 4.5, y - 4);
    ctx.lineTo(cx + 4.5, y + 16);
    ctx.lineTo(cx - 4.5, y + 16);
    ctx.lineTo(cx - 4.5, y - 4);
    ctx.lineTo(cx - 11, y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawCurbedDivider(ctx, x, topY, bottomY, pulse) {
    const curbW = 7;
    const segH = 15;
    for (let y = topY, idx = 0; y < bottomY; y += segH, idx++) {
      ctx.fillStyle = idx % 2 === 0 ? "#cbd5e1" : "#1e293b";
      ctx.fillRect(x - curbW / 2, y, curbW, Math.min(segH, bottomY - y));
    }

    const noseY = bottomY + 1;
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.roundRect(x - 9, noseY, 18, 12, 3);
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(x - 6, noseY + 4.5, 12, 2.5);

    ctx.fillStyle = `rgba(251, 191, 36, ${0.4 + 0.6 * pulse})`;
    ctx.beginPath();
    ctx.arc(x, noseY + 6, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawOuterEdges(ctx, height) {
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(this.roadLeft - 3, 0, 3, height);
    ctx.fillRect(this.roadRight, 0, 3, height);

    for (let y = 155; y < height - 55; y += 54) {
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.arc(this.roadRight + 15, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#854d0e";
      ctx.beginPath();
      ctx.arc(this.roadRight + 17, y + 1.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawClosedLaneOverlay(ctx, lx, laneWidth, height, pulse) {
    ctx.fillStyle = "rgba(239, 68, 68, 0.1)";
    ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);

    const barrierY = this.commitLineY - 24;
    const bw = laneWidth - 22;
    const bx = lx + 11;

    ctx.fillStyle = "#ea580c";
    ctx.beginPath();
    ctx.roundRect(bx, barrierY, bw, 20, 4);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    for (let sx = bx + 7; sx < bx + bw - 9; sx += 16) {
      ctx.fillRect(sx, barrierY + 5, 7, 9);
    }

    const beaconAlpha = 0.4 + 0.6 * pulse;
    ctx.fillStyle = `rgba(251, 191, 36, ${beaconAlpha})`;
    ctx.beginPath();
    ctx.arc(bx + 12, barrierY - 3, 4.5, 0, Math.PI * 2);
    ctx.arc(bx + bw - 12, barrierY - 3, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fca5a5";
    ctx.font = "700 11px Space Grotesk, Heebo, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.i18n.t("canvasClosed"), lx + laneWidth / 2, barrierY + 38);
  }

  _drawOcclusionCloud(ctx, cx, cy, maxW) {
    ctx.save();
    ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
    ctx.strokeStyle = "rgba(203, 213, 225, 0.42)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.roundRect(cx - maxW / 2, cy - 16, maxW, 32, 8);
    ctx.fill();
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "700 11px Space Grotesk, Heebo, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`? ${this.i18n.t("canvasHidden")}`, cx, cy + 3.5);
    ctx.restore();
  }

  _drawVehicle(
    ctx,
    cx,
    cy,
    w,
    h,
    category,
    isCargo,
    spec,
    isChecked,
    checkSec,
    progress,
    pulse
  ) {
    const x = cx - w / 2;
    const y = cy - h / 2;

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 3, w, h, 6);
    ctx.fill();

    // Side mirrors
    ctx.fillStyle = spec.color;
    ctx.fillRect(x - 2, y + h * 0.22, 2, 5);
    ctx.fillRect(x + w, y + h * 0.22, 2, 5);

    // Main body
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();

    if (category === "truck") {
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.roundRect(x + 2.5, y + h * 0.28, w - 5, h * 0.67, 3);
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 4, y + h * 0.1, w - 8, 5);
    } else if (category === "bus") {
      ctx.fillStyle = spec.roof;
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 6, w - 6, h - 12, 4);
      ctx.fill();
      ctx.fillStyle = "#ca8a04";
      ctx.fillRect(cx - 7, y + h * 0.3, 14, 9);
      ctx.fillRect(cx - 7, y + h * 0.6, 14, 9);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 4, y + 4, w - 8, 5);
    } else {
      ctx.fillStyle = spec.roof;
      ctx.beginPath();
      ctx.roundRect(x + 4, y + h * 0.24, w - 8, h * 0.5, 4);
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 5, y + h * 0.14, w - 10, Math.max(4, h * 0.1));

      // Neutral Commercial Cargo / Loaded Roof-Rack visual indicator
      if (isCargo) {
        // Strapped cargo box on roof + amber commercial beacon strip
        ctx.fillStyle = "#b45309";
        ctx.beginPath();
        ctx.roundRect(x + 5, y + h * 0.3, w - 10, h * 0.4, 3);
        ctx.fill();
        ctx.strokeStyle = "#fde68a";
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x + 5.5, y + h * 0.3, w - 11, h * 0.4);
        // Tie-down cross straps
        ctx.beginPath();
        ctx.moveTo(x + 5, y + h * 0.5);
        ctx.lineTo(x + w - 5, y + h * 0.5);
        ctx.stroke();
        // Subtle amber outline halo so players spot high-check-risk cargo quickly
        ctx.strokeStyle = `rgba(245, 158, 11, ${0.55 + 0.35 * pulse})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, 7);
        ctx.stroke();
      }
    }

    // Brake lights
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 3, y + h - 3.5, 6, 2.5);
    ctx.fillRect(x + w - 9, y + h - 3.5, 6, 2.5);

    ctx.fillStyle = "rgba(239, 68, 68, 0.24)";
    ctx.beginPath();
    ctx.ellipse(cx, y + h + 2, w * 0.42, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Service progress bar on front vehicle during 5x playback
    if (progress > 0 && progress < 1) {
      const bw = w + 6;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(cx - bw / 2, y - 7, bw, 4);
      ctx.fillStyle = isChecked ? "#ef4444" : "#10b981";
      ctx.fillRect(cx - bw / 2, y - 7, bw * progress, 4);
    }

    // Extended check callout bubble
    if (isChecked) {
      const txt =
        checkSec > 0
          ? `${this.i18n.t("canvasCheck")} +${Math.round(checkSec)}s`
          : this.i18n.t("canvasCheck");
      ctx.font = "700 9.5px JetBrains Mono, Space Grotesk, sans-serif";
      const tw = Math.max(52, ctx.measureText(txt).width + 12);
      ctx.fillStyle = `rgba(220, 38, 38, ${0.84 + 0.16 * pulse})`;
      ctx.beginPath();
      ctx.roundRect(cx - tw / 2, cy - 9, tw, 18, 5);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.fillText(txt, cx, cy + 3);
    }
  }

  _drawPlayerCar(ctx, cx, cy, isLocked, pulse) {
    const w = 30;
    const h = 46;
    const x = cx - w / 2;
    const y = cy - h / 2;

    const cone = ctx.createLinearGradient(cx, y, cx, y - 54);
    cone.addColorStop(0, "rgba(254, 243, 199, 0.42)");
    cone.addColorStop(1, "rgba(254, 243, 199, 0)");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x - 13, y - 54);
    ctx.lineTo(x + w + 13, y - 54);
    ctx.lineTo(x + w - 4, y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = isLocked
      ? `rgba(239, 68, 68, ${0.6 + 0.35 * pulse})`
      : `rgba(16, 185, 129, ${0.5 + 0.4 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - 5, y - 5, w + 10, h + 10, 10);
    ctx.stroke();

    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 7);
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.roundRect(x + 5, y + 12, w - 10, 21, 4);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x + 5, y + 6.5, w - 10, 6);

    ctx.fillStyle = "#0f172a";
    ctx.font = "800 9px Space Grotesk, Heebo, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.i18n.t("canvasYou"), cx, cy + 4);
  }

  _drawCanopy(ctx, lanes, laneWidth, state, isPlayback, isFinished, pulse) {
    const numLanes = lanes.length;

    const grad = ctx.createLinearGradient(0, 20, 0, this.boothY);
    grad.addColorStop(0, "#3b4659");
    grad.addColorStop(0.55, "#273142");
    grad.addColorStop(1, "#18202c");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(this.roadLeft - 14, 20, this.roadRight - this.roadLeft + 28, 74, 8);
    ctx.fill();

    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const lane = lanes[i];

      ctx.fillStyle = "#0c1017";
      ctx.beginPath();
      ctx.roundRect(cx - 22, 30, 44, 23, 5);
      ctx.fill();

      if (lane.is_closed) {
        ctx.fillStyle = `rgba(239, 68, 68, ${0.7 + 0.3 * pulse})`;
        ctx.font = "700 14px Space Grotesk, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("✕", cx, 46);
      } else {
        ctx.fillStyle = "#10b981";
        ctx.font = "700 13px Space Grotesk, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▼", cx, 46);
      }

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 12px Space Grotesk, Heebo, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${this.i18n.t("canvasLanePrefix")}${i + 1}`, cx, 71);

      if (!lane.is_closed) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "500 10.5px JetBrains Mono, monospace";
        ctx.fillText(`μ=${lane.mu.toFixed(2)}`, cx, 86);
      }

      // Live timer during playback OR final revealed wait time when finished
      if ((isPlayback || isFinished) && !lane.is_closed && state.evaluation) {
        const gtLane = state.evaluation.lanes[i];
        const isDone = isFinished || state.playbackTimeSec >= gtLane.actual_wait_sec;
        const displaySec = isDone ? gtLane.actual_wait_sec : state.playbackTimeSec;
        const isOracle = isFinished && state.evaluation.oracle_lane === i;

        ctx.fillStyle = isOracle
          ? "#059669"
          : isDone
            ? "#0f766e"
            : "#1e293b";
        ctx.beginPath();
        ctx.roundRect(cx - 28, this.boothY + 2, 56, 20, 5);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 10.5px JetBrains Mono, monospace";
        ctx.fillText(`${displaySec.toFixed(1)}s`, cx, this.boothY + 15.5);
      }
    }
  }
}
