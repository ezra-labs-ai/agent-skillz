interface WavePoint {
  row: number;
  col: number;
  expiresAt: number;
}

interface StadiumWave {
  startedAt: number;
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
  private running = false;
  private wavePoints: WavePoint[] = [];
  private clickWave: StadiumWave | null = null;
  private cheerLevels: Float32Array = new Float32Array(0);
  private lastTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas 2D is not available");
    }

    this.canvas = canvas;
    this.context = context;
    this.resize();

    window.addEventListener("resize", this.resize);
    this.canvas.addEventListener("pointermove", this.onPointerMove, { passive: true });
    this.canvas.addEventListener("pointerdown", this.onPointerDown, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibilityChange);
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
    this.stopLoop();
    window.removeEventListener("resize", this.resize);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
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
    if (this.isMotionReduced()) {
      this.stopLoop();
      this.wavePoints = [];
      this.clickWave = null;
      this.cheerLevels.fill(0);
    }
    this.draw();
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.stopLoop();
    } else if (this.hasActivity()) {
      this.startLoop();
    }
  };

  private startLoop() {
    if (this.running || this.isMotionReduced() || document.hidden) return;
    this.running = true;
    this.lastTime = performance.now();
    this.frame = requestAnimationFrame(this.animate);
  }

  private stopLoop() {
    cancelAnimationFrame(this.frame);
    this.running = false;
  }

  private hasActivity(): boolean {
    if (this.clickWave || this.wavePoints.length > 0) return true;
    for (let i = 0; i < this.cheerLevels.length; i += 1) {
      if (this.cheerLevels[i] > 0.001) return true;
    }
    return false;
  }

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
    this.draw();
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
    const last = this.wavePoints[this.wavePoints.length - 1];
    if (last && last.row === row && last.col === col) {
      last.expiresAt = now + 520;
      return;
    }
    this.wavePoints.push({ row, col, expiresAt: now + 520 });
    if (this.wavePoints.length > 14) {
      this.wavePoints.shift();
    }
  }

  private onPointerMove = (event: PointerEvent) => {
    if (this.isMotionReduced()) return;
    const seat = this.pointerSeat(event);
    if (!seat) return;
    this.pushWavePoint(seat.row, seat.col, performance.now());
    this.startLoop();
  };

  private onPointerDown = () => {
    if (this.isMotionReduced()) return;
    this.clickWave = {
      startedAt: performance.now(),
      speed: 7.5,
      width: 3.2,
    };
    this.startLoop();
  };

  private animate = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.step(now, dt);
    this.draw();

    if (this.hasActivity()) {
      this.frame = requestAnimationFrame(this.animate);
    } else {
      this.running = false;
    }
  };

  private step(now: number, dt: number) {
    this.wavePoints = this.wavePoints.filter((pt) => pt.expiresAt > now);

    let waveCenterCol = -999;
    if (this.clickWave) {
      const elapsed = (now - this.clickWave.startedAt) / 1000;
      waveCenterCol = -this.clickWave.width + elapsed * this.clickWave.speed;

      if (waveCenterCol > this.cols + this.clickWave.width + this.rows * 0.28 + 2) {
        this.clickWave = null;
      }
    }

    const rateUp = dt * 6.5;
    const rateDown = dt * 3.4;

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        let cheering = false;

        if (this.wavePoints.length > 0) {
          for (let i = 0; i < this.wavePoints.length; i += 1) {
            const pt = this.wavePoints[i];
            const dr = r - pt.row;
            const dc = c - pt.col;
            if (dr * dr + dc * dc < 14) {
              cheering = true;
              break;
            }
          }
        }

        if (!cheering && this.clickWave) {
          const slantedCenter = waveCenterCol - r * 0.25;
          if (Math.abs(c - slantedCenter) < this.clickWave.width) {
            cheering = true;
          }
        }

        const idx = r * this.cols + c;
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
      // Arms Up Cheering Frame (monochrome sprites from RetroCrowdWidget)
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

  private draw() {
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);

    const maxLift = 5 * this.pixelScale;

    for (let r = 0; r < this.rows; r += 1) {
      const y = this.rowY(r);
      for (let c = 0; c < this.cols; c += 1) {
        const x = this.offsetX + c * this.cellW;
        const level = this.cheerLevels[r * this.cols + c] ?? 0;
        const isCheering = level > 0.35;
        const lift = level * maxLift;
        this.drawSpectator(x, y, isCheering, lift);
      }
    }
  }
}
