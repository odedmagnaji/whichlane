/**
 * Stylized night-checkpoint top-down 2D Canvas renderer.
 * Features:
 * - Wide metallic canopy with warm overhead floodlights & green/red lane signs
 * - Black-and-white curbed lane dividers starting at the Commit Line (30m)
 * - Painted Commit Line (Point of No Return) across the road
 * - Orange-and-white Jersey barriers with blinking amber beacons for closed lanes
 * - Detailed cartoon top-down vehicles (mirrors, cargo beds, bus AC units, brake glow)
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
    this.roadLeft = 56;
    this.roadRight = canvas.width - 56;
    this.canopyY = 64;
    this.boothY = 102;
    this.commitLineY = canvas.height - 152; // ~30m before queue tail / solid curbs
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
    const pulse = (Math.sin(timestampMs / 240) + 1) / 2;

    // 1. Matte dark night shoulder & asphalt roadbed
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#1c222d";
    ctx.fillRect(this.roadLeft, 0, roadWidth, height);

    // Subtle asphalt vertical texture bands
    ctx.fillStyle = "rgba(255, 255, 255, 0.015)";
    for (let i = 0; i < numLanes; i += 2) {
      ctx.fillRect(this.roadLeft + i * laneWidth, 0, laneWidth, height);
    }

    // Warm overhead floodlight glow beneath canopy
    const glow = ctx.createRadialGradient(
      width / 2,
      this.canopyY + 30,
      25,
      width / 2,
      this.canopyY + 65,
      roadWidth * 0.6
    );
    glow.addColorStop(0, "rgba(251, 191, 36, 0.2)");
    glow.addColorStop(0.55, "rgba(245, 158, 11, 0.06)");
    glow.addColorStop(1, "rgba(28, 34, 45, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(this.roadLeft, 0, roadWidth, 340);

    // 2. Lane highlights, dashed approach lines, solid curbed islands, and Commit Line
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const lane = lanes[i];

      // Selected lane subtle highlight
      if (state.playerLane === i && !lane.is_closed) {
        ctx.fillStyle =
          state.zone === "locked"
            ? "rgba(239, 68, 68, 0.09)"
            : "rgba(56, 189, 248, 0.09)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      // Oracle winning lane after round reveal
      if (state.evaluation && state.evaluation.oracle_lane === i) {
        ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      if (!lane.is_closed) {
        this._drawRoadArrow(ctx, cx, height - 92);
      } else {
        this._drawClosedLaneOverlay(ctx, lx, laneWidth, height, pulse);
      }

      // Divider between lanes:
      // Above commitLineY -> solid black/white curbed island (cannot cross!)
      // Below commitLineY -> dashed white highway lane lines (can switch!)
      if (i < numLanes - 1) {
        const divX = lx + laneWidth;
        this._drawCurbedDivider(ctx, divX, this.boothY - 4, this.commitLineY, pulse);
        this._drawDashedApproachLine(ctx, divX, this.commitLineY + 24, height - 10);
      }
    }

    // Draw painted Commit Line (Point of No Return) across the road
    this._drawCommitLine(ctx, roadWidth, state.zone === "locked");

    // Outer yellow highway shoulder lines & concrete domes
    this._drawOuterEdges(ctx, height);

    // 3. Vehicles in each lane
    const revealedLanes = state.evaluation ? state.evaluation.lanes : null;
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const pubLane = lanes[i];
      if (pubLane.is_closed) continue;

      const vehicles = revealedLanes ? revealedLanes[i].vehicles : pubLane.visible_vehicles;
      const startY = this.boothY + 26;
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
        this._drawVehicle(ctx, cx, cursorY + vh / 2, vw, vh, v.category, spec, isChecked, pulse);
        cursorY += vh + 8 * scale;
      }
    }

    // 4. Player's car moving from 200m (bottom) up across the Commit Line (30m) to queue tail (0m)
    if (state.playerLane >= 0 && state.playerLane < numLanes) {
      const targetX = this.roadLeft + state.playerLane * laneWidth + laneWidth / 2;
      if (state.playerVisualX === null) {
        state.playerVisualX = targetX;
      } else {
        state.playerVisualX += (targetX - state.playerVisualX) * 0.22;
      }

      const progress = Math.max(0, Math.min(1, state.approachProgress));
      // 0.0 -> approachBottomY (200m), 0.85 -> commitLineY (30m), 1.0 -> just past commit line
      const endY = this.commitLineY - 26;
      const playerY = this.approachBottomY - progress * (this.approachBottomY - endY);
      this._drawPlayerCar(ctx, state.playerVisualX, playerY, state.zone === "locked", pulse);
    }

    // 5. Overhead Metallic Canopy & Booths
    this._drawCanopyAndBooths(ctx, lanes, laneWidth, state.evaluation, pulse);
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

    // Small centered highway label pill
    const label = this.i18n.t("canvasCommitLine");
    ctx.font = "700 10px Space Grotesk, Heebo, sans-serif";
    const tw = ctx.measureText(label).width + 18;
    const cx = this.roadLeft + roadWidth / 2;
    ctx.fillStyle = isLocked ? "rgba(127, 29, 29, 0.9)" : "rgba(15, 23, 42, 0.88)";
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

    // Orange plastic Jersey barrier nose + blinking amber beacon at Commit Line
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

  _drawVehicle(ctx, cx, cy, w, h, category, spec, isChecked, pulse) {
    const x = cx - w / 2;
    const y = cy - h / 2;

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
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
      // Cab front + distinct lighter cargo trailer box
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.roundRect(x + 2.5, y + h * 0.28, w - 5, h * 0.67, 3);
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 4, y + h * 0.1, w - 8, 5);
    } else if (category === "bus") {
      // Roof with two AC pods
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
      // Sedan / Van cabin & windshield
      ctx.fillStyle = spec.roof;
      ctx.beginPath();
      ctx.roundRect(x + 4, y + h * 0.24, w - 8, h * 0.5, 4);
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 5, y + h * 0.14, w - 10, Math.max(4, h * 0.1));
    }

    // Brake lights + subtle red reflection
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 3, y + h - 3.5, 6, 2.5);
    ctx.fillRect(x + w - 9, y + h - 3.5, 6, 2.5);

    ctx.fillStyle = "rgba(239, 68, 68, 0.24)";
    ctx.beginPath();
    ctx.ellipse(cx, y + h + 2, w * 0.42, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isChecked) {
      ctx.fillStyle = `rgba(220, 38, 38, ${0.82 + 0.18 * pulse})`;
      ctx.beginPath();
      ctx.roundRect(cx - 25, cy - 9, 50, 17, 5);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 9.5px Space Grotesk, Heebo, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(this.i18n.t("canvasCheck"), cx, cy + 3);
    }
  }

  _drawPlayerCar(ctx, cx, cy, isLocked, pulse) {
    const w = 30;
    const h = 46;
    const x = cx - w / 2;
    const y = cy - h / 2;

    // Headlight cones
    const cone = ctx.createLinearGradient(cx, y, cx, y - 54);
    cone.addColorStop(0, "rgba(254, 243, 199, 0.4)");
    cone.addColorStop(1, "rgba(254, 243, 199, 0)");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x - 13, y - 54);
    ctx.lineTo(x + w + 13, y - 54);
    ctx.lineTo(x + w - 4, y);
    ctx.closePath();
    ctx.fill();

    // Status ring (emerald/sky when free to switch, red when locked past Commit Line)
    ctx.strokeStyle = isLocked
      ? `rgba(239, 68, 68, ${0.6 + 0.35 * pulse})`
      : `rgba(16, 185, 129, ${0.5 + 0.4 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - 5, y - 5, w + 10, h + 10, 10);
    ctx.stroke();

    // Car body (crisp white-silver sporty hatchback)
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

  _drawCanopyAndBooths(ctx, lanes, laneWidth, evaluation, pulse) {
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

      if (evaluation && !lane.is_closed) {
        const gtLane = evaluation.lanes[i];
        const isOracle = evaluation.oracle_lane === i;
        ctx.fillStyle = isOracle ? "#059669" : "#1e293b";
        ctx.beginPath();
        ctx.roundRect(cx - 28, this.boothY + 2, 56, 20, 5);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 10.5px JetBrains Mono, monospace";
        ctx.fillText(`${gtLane.actual_wait_sec.toFixed(1)}s`, cx, this.boothY + 15.5);
      }
    }
  }
}
