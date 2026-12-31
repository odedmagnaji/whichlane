/**
 * Stylized night-checkpoint top-down 2D Canvas renderer.
 * Inspired by real evening checkpoint aesthetics: metallic canopy with warm floodlights,
 * black-and-white curbed dividers, orange Jersey barriers with flashing amber beacons,
 * green/red overhead lane status indicators, and playful cartoon vehicles.
 */

const VEHICLE_STYLES = {
  sedan: { w: 28, h: 42, color: "#60a5fa", roof: "#93c5fd" },
  van: { w: 32, h: 50, color: "#a78bfa", roof: "#c4b5fd" },
  truck: { w: 36, h: 68, color: "#fb923c", roof: "#fdba74" },
  bus: { w: 38, h: 78, color: "#facc15", roof: "#fef08a" },
};

export class CheckpointRenderer {
  constructor(canvas, i18n) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.i18n = i18n;
    this.roadLeft = 56;
    this.roadRight = canvas.width - 56;
    this.canopyY = 66;
    this.boothY = 104;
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
    const pulse = (Math.sin(timestampMs / 240) + 1) / 2;

    // 1. Night background & shoulders
    ctx.fillStyle = "#0e131f";
    ctx.fillRect(0, 0, width, height);

    // Asphalt roadbed
    ctx.fillStyle = "#1f2633";
    ctx.fillRect(this.roadLeft, 0, roadWidth, height);

    // Warm overhead floodlight glow beneath the canopy
    const glow = ctx.createRadialGradient(
      width / 2,
      this.canopyY + 28,
      30,
      width / 2,
      this.canopyY + 60,
      roadWidth * 0.62
    );
    glow.addColorStop(0, "rgba(253, 224, 71, 0.22)");
    glow.addColorStop(0.55, "rgba(251, 191, 36, 0.08)");
    glow.addColorStop(1, "rgba(31, 38, 51, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(this.roadLeft, 0, roadWidth, 340);

    // 2. Lane surfaces, arrows, and black/white curbed dividers
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const lane = lanes[i];

      // Highlight player's selected lane
      if (state.playerLane === i && !lane.is_closed) {
        ctx.fillStyle = "rgba(56, 189, 248, 0.11)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      // Highlight Oracle winning lane after round reveal
      if (state.evaluation && state.evaluation.oracle_lane === i) {
        ctx.fillStyle = "rgba(34, 197, 94, 0.14)";
        ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);
      }

      // White painted lane arrow near the approach
      if (!lane.is_closed) {
        this._drawRoadArrow(ctx, cx, height - 115);
      } else {
        this._drawClosedLaneOverlay(ctx, lx, laneWidth, height, pulse);
      }

      // Curbed black-and-white lane island divider on right edge of lane
      if (i < numLanes - 1) {
        this._drawCurbedDivider(ctx, lx + laneWidth, this.boothY - 6, height - 140, pulse);
      }
    }

    // Road outer yellow-and-black edge lines + yellow concrete dome bollards
    this._drawOuterEdges(ctx, height);

    // 3. Vehicles in each lane (public view during play, full ground truth after reveal)
    const revealedLanes = state.evaluation ? state.evaluation.lanes : null;
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const pubLane = lanes[i];
      if (pubLane.is_closed) continue;

      const vehicles = revealedLanes ? revealedLanes[i].vehicles : pubLane.visible_vehicles;
      const startY = this.boothY + 26;
      const maxQueueY = this.approachBottomY - 82;

      // If occlusion is active during gameplay, draw mystery cloud near the booth
      let cursorY = startY;
      if (!revealedLanes && pubLane.has_occlusion) {
        this._drawOcclusionCloud(ctx, cx, cursorY + 20, laneWidth - 20);
        cursorY += 54;
      }

      // Scale spacing gently if many vehicles in queue so they fit neatly
      const totalRawH = vehicles.reduce(
        (acc, v) => acc + (VEHICLE_STYLES[v.category]?.h || 42) + 8,
        0
      );
      const availH = Math.max(120, maxQueueY - cursorY);
      const scale = totalRawH > availH ? Math.max(0.58, availH / totalRawH) : 1.0;

      for (const v of vehicles) {
        const spec = VEHICLE_STYLES[v.category] || VEHICLE_STYLES.sedan;
        const vw = Math.min(laneWidth - 22, spec.w * scale);
        const vh = spec.h * scale;
        const isChecked = Boolean(revealedLanes && v.has_extended_check);

        this._drawVehicle(ctx, cx, cursorY + vh / 2, vw, vh, spec, isChecked, pulse);
        cursorY += vh + 8 * scale;
      }
    }

    // 4. Player's car (or Auto-Sim highlighted bot car)
    if (state.playerLane >= 0 && state.playerLane < numLanes) {
      const targetX = this.roadLeft + state.playerLane * laneWidth + laneWidth / 2;
      if (state.playerVisualX === null) {
        state.playerVisualX = targetX;
      } else {
        state.playerVisualX += (targetX - state.playerVisualX) * 0.22;
      }

      const progress = Math.max(0, Math.min(1, state.approachProgress));
      const playerY =
        this.approachBottomY - progress * (this.approachBottomY - (this.boothY + 275));

      this._drawPlayerCar(ctx, state.playerVisualX, playerY, pulse);
    }

    // 5. Overhead Metallic Canopy + Booths + Lane Status Lights (Green / Red)
    this._drawCanopyAndBooths(ctx, lanes, laneWidth, state.evaluation, pulse);
  }

  _drawRoadArrow(ctx, cx, y) {
    ctx.save();
    ctx.fillStyle = "rgba(226, 232, 240, 0.22)";
    ctx.beginPath();
    ctx.moveTo(cx, y - 22);
    ctx.lineTo(cx + 12, y - 4);
    ctx.lineTo(cx + 5, y - 4);
    ctx.lineTo(cx + 5, y + 18);
    ctx.lineTo(cx - 5, y + 18);
    ctx.lineTo(cx - 5, y - 4);
    ctx.lineTo(cx - 12, y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawCurbedDivider(ctx, x, topY, bottomY, pulse) {
    const curbW = 8;
    const segH = 16;
    for (let y = topY, idx = 0; y < bottomY; y += segH, idx++) {
      ctx.fillStyle = idx % 2 === 0 ? "#e2e8f0" : "#1e293b";
      ctx.fillRect(x - curbW / 2, y, curbW, Math.min(segH, bottomY - y));
    }

    // Orange plastic Jersey barrier nose + blinking amber beacon at bottom of island
    const noseY = bottomY + 4;
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.roundRect(x - 10, noseY, 20, 14, 4);
    ctx.fill();

    // Reflective white stripe
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(x - 7, noseY + 5, 14, 3);

    // Blinking amber beacon
    ctx.fillStyle = `rgba(251, 191, 36, ${0.45 + 0.55 * pulse})`;
    ctx.beginPath();
    ctx.arc(x, noseY + 7, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawOuterEdges(ctx, height) {
    // Yellow shoulder lines
    ctx.fillStyle = "#eab308";
    ctx.fillRect(this.roadLeft - 4, 0, 4, height);
    ctx.fillRect(this.roadRight, 0, 4, height);

    // Yellow concrete dome bollards along right shoulder
    for (let y = 160; y < height - 60; y += 54) {
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(this.roadRight + 16, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#a16207";
      ctx.beginPath();
      ctx.arc(this.roadRight + 18, y + 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawClosedLaneOverlay(ctx, lx, laneWidth, height, pulse) {
    // Subtle dark red tint
    ctx.fillStyle = "rgba(239, 68, 68, 0.12)";
    ctx.fillRect(lx + 4, this.boothY, laneWidth - 8, height - this.boothY);

    // Orange-red Jersey barrier blocking lane entrance
    const barrierY = height - 160;
    const bw = laneWidth - 22;
    const bx = lx + 11;

    ctx.fillStyle = "#ea580c";
    ctx.beginPath();
    ctx.roundRect(bx, barrierY, bw, 22, 5);
    ctx.fill();

    // Red/white reflective hazard stripes on barrier
    ctx.fillStyle = "#ffffff";
    for (let sx = bx + 8; sx < bx + bw - 10; sx += 18) {
      ctx.fillRect(sx, barrierY + 6, 8, 10);
    }

    // Dual flashing amber beacons on the barrier
    const beaconAlpha = 0.4 + 0.6 * pulse;
    ctx.fillStyle = `rgba(251, 191, 36, ${beaconAlpha})`;
    ctx.beginPath();
    ctx.arc(bx + 14, barrierY - 3, 5, 0, Math.PI * 2);
    ctx.arc(bx + bw - 14, barrierY - 3, 5, 0, Math.PI * 2);
    ctx.fill();

    // CLOSED label
    ctx.fillStyle = "#fca5a5";
    ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.i18n.t("canvasClosed"), lx + laneWidth / 2, barrierY + 42);
  }

  _drawOcclusionCloud(ctx, cx, cy, maxW) {
    ctx.save();
    ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
    ctx.strokeStyle = "rgba(203, 213, 225, 0.45)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.roundRect(cx - maxW / 2, cy - 18, maxW, 34, 10);
    ctx.fill();
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 11px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`? ${this.i18n.t("canvasHidden")}`, cx, cy + 3);
    ctx.restore();
  }

  _drawVehicle(ctx, cx, cy, w, h, spec, isChecked, pulse) {
    const x = cx - w / 2;
    const y = cy - h / 2;

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 3, w, h, 7);
    ctx.fill();

    // Body
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 7);
    ctx.fill();

    // Roof / cabin
    ctx.fillStyle = spec.roof;
    ctx.beginPath();
    ctx.roundRect(x + 4, y + h * 0.22, w - 8, h * 0.52, 4);
    ctx.fill();

    // Windshield (facing top/booth)
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x + 5, y + h * 0.14, w - 10, Math.max(4, h * 0.1));

    // Glowing red brake lights at rear (facing player)
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 3, y + h - 4, 6, 3);
    ctx.fillRect(x + w - 9, y + h - 4, 6, 3);

    // Subtle red brake-light glow
    ctx.fillStyle = "rgba(239, 68, 68, 0.28)";
    ctx.beginPath();
    ctx.ellipse(cx, y + h + 2, w * 0.45, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Extended check badge after reveal
    if (isChecked) {
      ctx.fillStyle = `rgba(239, 68, 68, ${0.75 + 0.25 * pulse})`;
      ctx.beginPath();
      ctx.roundRect(cx - 26, cy - 10, 52, 18, 6);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 10px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(this.i18n.t("canvasCheck"), cx, cy + 3);
    }
  }

  _drawPlayerCar(ctx, cx, cy, pulse) {
    const w = 32;
    const h = 48;
    const x = cx - w / 2;
    const y = cy - h / 2;

    // Warm headlight cones pointing forward
    const cone = ctx.createLinearGradient(cx, y, cx, y - 56);
    cone.addColorStop(0, "rgba(254, 249, 195, 0.42)");
    cone.addColorStop(1, "rgba(254, 249, 195, 0)");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x - 14, y - 56);
    ctx.lineTo(x + w + 14, y - 56);
    ctx.lineTo(x + w - 4, y);
    ctx.closePath();
    ctx.fill();

    // Cyan aura ring
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.5 + 0.45 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(x - 5, y - 5, w + 10, h + 10, 11);
    ctx.stroke();

    // Car body
    ctx.fillStyle = "#06b6d4";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();

    ctx.fillStyle = "#67e8f9";
    ctx.beginPath();
    ctx.roundRect(x + 5, y + 12, w - 10, 22, 5);
    ctx.fill();

    // Windshield
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x + 5, y + 7, w - 10, 6);

    // Label
    ctx.fillStyle = "#042f2e";
    ctx.font = "bold 9px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.i18n.t("canvasYou"), cx, cy + 4);
  }

  _drawCanopyAndBooths(ctx, lanes, laneWidth, evaluation, pulse) {
    const numLanes = lanes.length;

    // Wide flat metallic canopy roof spanning all lanes
    const grad = ctx.createLinearGradient(0, 24, 0, this.boothY);
    grad.addColorStop(0, "#475569");
    grad.addColorStop(0.5, "#334155");
    grad.addColorStop(1, "#1e293b");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(this.roadLeft - 14, 24, this.roadRight - this.roadLeft + 28, 72, 10);
    ctx.fill();

    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Per-lane status light, lane number, mu speed badge & post-round wait time
    for (let i = 0; i < numLanes; i++) {
      const lx = this.roadLeft + i * laneWidth;
      const cx = lx + laneWidth / 2;
      const lane = lanes[i];

      // Overhead status box
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.roundRect(cx - 24, 34, 48, 24, 6);
      ctx.fill();

      if (lane.is_closed) {
        ctx.fillStyle = `rgba(239, 68, 68, ${0.7 + 0.3 * pulse})`;
        ctx.font = "bold 15px Inter, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("✕", cx, 51);
      } else {
        ctx.fillStyle = "#22c55e";
        ctx.font = "bold 14px Inter, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▼", cx, 51);
      }

      // Lane number + booth speed mu
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${this.i18n.t("canvasLanePrefix")}${i + 1}`, cx, 75);

      if (!lane.is_closed) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "11px Inter, Segoe UI, sans-serif";
        ctx.fillText(`μ=${lane.mu.toFixed(2)}`, cx, 90);
      }

      // Post-round revealed actual wait pill
      if (evaluation && !lane.is_closed) {
        const gtLane = evaluation.lanes[i];
        const isOracle = evaluation.oracle_lane === i;
        ctx.fillStyle = isOracle ? "#16a34a" : "#1e293b";
        ctx.beginPath();
        ctx.roundRect(cx - 28, this.boothY + 2, 56, 20, 6);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 11px Inter, Segoe UI, sans-serif";
        ctx.fillText(`${gtLane.actual_wait_sec.toFixed(1)}s`, cx, this.boothY + 16);
      }
    }
  }
}
