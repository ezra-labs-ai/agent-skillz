interface WavePoint {
  row: number;
  col: number;
  expiresAt: number;
}

interface AmbientWave {
  startedAt: number;
  direction: 1 | -1;
  speed: number; // cols per second
  width: number;
}

export class CrowdField {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly rootObserver: MutationObserver;
  private readonly resizeObserver: ResizeObserver | null;

  private readonly rows = 12;
  private cols = 28;
  private width = 0;
  private height = 0;
  private pixelScale = 1.5;
  private cellW = 18;
  private cellH = 22;
  private aisleGap = 8;
  private offsetX = 0;
  private offsetY = 0;

  private frame = 0;
  private globalCheerUntil = 0;
  private wavePoints: WavePoint[] = [];
  private ambientWave: AmbientWave | null = null;
  private nextAmbientAt = 0;
  private cheerLevels: Float32Array = new Float32Array(0);
  private seatPhases: Float32Array = new Float32Array(0);
  private lastTime = 0;
  private isPointerDown = false;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas 2D is not available");
    }

    this.canvas = canvas;
    this.context = context;
    this.resize();
    this.nextAmbientAt = performance.now() + 900;
    this.syncAnimation();

    window.addEventListener("resize", this.resize);
    this.canvas.addEventListener("pointermove", this.onPointerMove, { passive: true });
    this.canvas.addEventListener("pointerdown", this.onPointerDown, { passive: true });
    window.addEventListener("pointerup", this.onPointerUp, { passive: true });
    this.canvas.addEventListener("pointerleave", this.onPointerLeave, { passive: true });
    document.addEventListener("visibilitychange", this.syncAnimation);
    this.motionQuery.addEventListener("change", this.onMotionChange);

    this.rootObserver = new MutationObserver(this.onMotionChange);
    this.rootObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });

    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(this.resize);
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      this.resizeObserver = null;
    }
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.resize);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    document.removeEventListener("visibilitychange", this.syncAnimation);
    this.motionQuery.removeEventListener("change", this.onMotionChange);
    this.rootObserver.disconnect();
    this.resizeObserver?.disconnect();
  }

  private isMotionReduced(): boolean {
    return (
      this.motionQuery.matches ||
      document.documentElement.classList.contains("a11y-reduce-motion")
    );
  }

  private onMotionChange = () => {
    this.syncAnimation();
    this.draw(performance.now());
  };

  private resize = () => {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : null;
    const nextWidth = Math.max(280, Math.round(rect ? rect.width : 640));

    this.pixelScale = nextWidth < 460 ? 1.25 : 1.5;
    const spriteW = 12 * this.pixelScale;
    const spriteH = 16 * this.pixelScale;
    const gapX = Math.round(4 * this.pixelScale);
    const gapY = Math.round(4 * this.pixelScale);
    this.aisleGap = Math.round(6 * this.pixelScale);

    this.cellW = spriteW + gapX;
    this.cellH = spriteH + gapY;
    this.cols = Math.max(14, Math.min(32, Math.floor((nextWidth + gapX) / this.cellW)));

    const totalGridW = this.cols * this.cellW - gapX;
    const topJumpPad = Math.round(6 * this.pixelScale);
    const totalGridH = topJumpPad + this.rows * this.cellH + this.aisleGap * 2;

    if (nextWidth === this.width && totalGridH === this.height && this.cheerLevels.length > 0) {
      return;
    }

    this.width = nextWidth;
    this.height = totalGridH;
    this.offsetX = Math.floor((this.width - totalGridW) / 2);
    this.offsetY = topJumpPad;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.canvas.style.height = `${this.height}px`;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.context.imageSmoothingEnabled = false;

    this.cheerLevels = new Float32Array(this.rows * this.cols);
    this.seatPhases = new Float32Array(this.rows * this.cols);
    for (let i = 0; i < this.seatPhases.length; i += 1) {
      this.seatPhases[i] = Math.random() * Math.PI * 2;
    }
    this.draw(performance.now());
  };

  private rowY(r: number): number {
    let extra = 0;
    if (r > 4) extra += this.aisleGap;
    if (r > 8) extra += this.aisleGap;
    return this.offsetY + r * this.cellH + extra;
  }

  private pointerSeat(event: PointerEvent): { row: number; col: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const col = Math.floor((x - this.offsetX) / this.cellW);
    if (col < 0 || col >= this.cols) return null;

    let bestRow = -1;
    for (let r = 0; r < this.rows; r += 1) {
      const top = this.rowY(r);
      if (y >= top - 4 && y <= top + this.cellH) {
        bestRow = r;
        break;
      }
    }
    if (bestRow < 0) return null;
    return { row: bestRow, col };
  }

  private pushWavePoint(row: number, col: number, now: number) {
    this.wavePoints.push({ row, col, expiresAt: now + 340 });
    if (this.wavePoints.length > 18) {
      this.wavePoints.shift();
    }
  }

  private onPointerMove = (event: PointerEvent) => {
    if (this.isMotionReduced()) return;
    const seat = this.pointerSeat(event);
    if (!seat) return;
    this.pushWavePoint(seat.row, seat.col, performance.now());
  };

  private onPointerDown = (event: PointerEvent) => {
    if (this.isMotionReduced()) return;
    this.isPointerDown = true;
    const now = performance.now();
    this.globalCheerUntil = now + 1200;
    const seat = this.pointerSeat(event);
    if (seat) {
      this.pushWavePoint(seat.row, seat.col, now);
    }
  };

  private onPointerUp = () => {
    this.isPointerDown = false;
  };

  private onPointerLeave = () => {
    this.isPointerDown = false;
  };

  private syncAnimation = () => {
    cancelAnimationFrame(this.frame);
    if (!this.isMotionReduced() && !document.hidden) {
      this.lastTime = performance.now();
      this.frame = requestAnimationFrame(this.animate);
    }
  };

  private animate = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.step(now, dt);
    this.draw(now);
    this.frame = requestAnimationFrame(this.animate);
  };

  private step(now: number, dt: number) {
    this.wavePoints = this.wavePoints.filter((pt) => pt.expiresAt > now);

    if (!this.ambientWave && now >= this.nextAmbientAt && now > this.globalCheerUntil && this.wavePoints.length === 0) {
      const direction: 1 | -1 = Math.random() < 0.7 ? 1 : -1;
      this.ambientWave = {
        startedAt: now,
        direction,
        speed: 14,
        width: 3.4,
      };
    }

    let ambientCenterCol = -999;
    if (this.ambientWave) {
      const elapsed = (now - this.ambientWave.startedAt) / 1000;
      const travel = elapsed * this.ambientWave.speed;
      ambientCenterCol =
        this.ambientWave.direction === 1
          ? -this.ambientWave.width + travel
          : this.cols + this.ambientWave.width - travel;

      if (
        (this.ambientWave.direction === 1 && ambientCenterCol > this.cols + this.ambientWave.width + 2) ||
        (this.ambientWave.direction === -1 && ambientCenterCol < -this.ambientWave.width - 2)
      ) {
        this.ambientWave = null;
        this.nextAmbientAt = now + 2600 + Math.random() * 2400;
      }
    }

    const globalActive = now < this.globalCheerUntil || this.isPointerDown;
    const rateUp = dt * 15;
    const rateDown = dt * 9;

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        let cheering = globalActive;

        if (!cheering && this.wavePoints.length > 0) {
          for (let i = 0; i < this.wavePoints.length; i += 1) {
            const pt = this.wavePoints[i];
            const dr = r - pt.row;
            const dc = c - pt.col;
            if (dr * dr + dc * dc < 16) {
              cheering = true;
              break;
            }
          }
        }

        if (!cheering && this.ambientWave) {
          const slantedCenter = ambientCenterCol - r * 0.25 * this.ambientWave.direction;
          if (Math.abs(c - slantedCenter) < this.ambientWave.width) {
            cheering = true;
          }
        }

        const idx = r * this.cols + c;
        if (!cheering) {
          // Lively ambient cheering pockets so spectators are always actively rooting
          const phase = this.seatPhases[idx] ?? 0;
          const pulse = Math.sin(now * 0.0032 + phase) * Math.sin(now * 0.0017 + phase * 1.9);
          if (pulse > 0.56) {
            cheering = true;
          }
        }

        const current = this.cheerLevels[idx];
        if (cheering) {
          this.cheerLevels[idx] = Math.min(1, current + rateUp);
        } else {
          this.cheerLevels[idx] = Math.max(0, current - rateDown);
        }
      }
    }
  }

  private drawSpectator(x: number, y: number, cheering: boolean, liftPx: number) {
    const ctx = this.context;
    const s = this.pixelScale;
    const baseY = Math.round(y - liftPx);
    const baseX = Math.round(x);

    if (cheering) {
      // Arms Up Cheering Frame (exact monochrome sprites from RetroCrowdWidget)
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(baseX + 2 * s, baseY + 2 * s, 2 * s, 2 * s); // Left Hand Up
      ctx.fillRect(baseX + 8 * s, baseY + 2 * s, 2 * s, 2 * s); // Right Hand Up
      ctx.fillRect(baseX + 3 * s, baseY + 8 * s, 6 * s, 6 * s); // Torso

      ctx.fillStyle = "#888888";
      ctx.fillRect(baseX + 4 * s, baseY + 4 * s, 4 * s, 4 * s); // Head

      ctx.fillStyle = "#000000";
      ctx.fillRect(baseX + 5 * s, baseY + 6 * s, 2 * s, 1 * s); // Mouth Open
    } else {
      // Seated Neutral Frame
      ctx.fillStyle = "#555555";
      ctx.fillRect(baseX + 4 * s, baseY + 5 * s, 4 * s, 4 * s); // Head

      ctx.fillStyle = "#222222";
      ctx.fillRect(baseX + 5 * s, baseY + 6 * s, 2 * s, 1 * s); // Eyes/Face line

      ctx.fillStyle = "#aaaaaa";
      ctx.fillRect(baseX + 2 * s, baseY + 9 * s, 8 * s, 5 * s); // Seated Body
    }
  }

  private draw(_now: number) {
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);

    const reduced = this.isMotionReduced();
    const maxLift = 5 * this.pixelScale;

    for (let r = 0; r < this.rows; r += 1) {
      const y = this.rowY(r);
      for (let c = 0; c < this.cols; c += 1) {
        const x = this.offsetX + c * this.cellW;
        let level: number;

        if (reduced) {
          // Static diagonal wave snapshot when motion is stopped
          const diag = Math.abs(c - (this.cols * 0.55 - r * 0.25));
          level = diag < 3 ? 1 : 0;
        } else {
          level = this.cheerLevels[r * this.cols + c] ?? 0;
        }

        const isCheering = level > 0.35;
        const lift = level * maxLift;
        this.drawSpectator(x, y, isCheering, lift);
      }
    }
  }
}
