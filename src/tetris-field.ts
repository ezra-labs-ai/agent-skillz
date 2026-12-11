type Shape = number[][];

interface Piece {
  shape: Shape;
  x: number;
  y: number;
  targetX: number;
  targetRotation: number;
  rotationsDone: number;
}

interface FlashRow {
  row: number;
  startedAt: number;
}

const SHAPES: Shape[] = [
  [
    [1, 1, 1, 1],
  ],
  [
    [1, 1],
    [1, 1],
  ],
  [
    [0, 1, 0],
    [1, 1, 1],
  ],
  [
    [0, 1, 1],
    [1, 1, 0],
  ],
  [
    [1, 1, 0],
    [0, 1, 1],
  ],
  [
    [1, 0, 0],
    [1, 1, 1],
  ],
  [
    [0, 0, 1],
    [1, 1, 1],
  ],
];

function rotateMatrix(shape: Shape): Shape {
  const rows = shape.length;
  const cols = shape[0].length;
  const next: Shape = Array.from({ length: cols }, () => Array(rows).fill(0));
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      next[c][rows - 1 - r] = shape[r][c];
    }
  }
  return next;
}

export class TetrisField {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly themeObserver: MutationObserver;
  private readonly resizeObserver: ResizeObserver | null;
  private width = 0;
  private height = 0;
  private cellSize = 32;
  private cols = 0;
  private rows = 0;
  private offsetX = 0;
  private offsetY = 0;
  private grid: number[][] = [];
  private active: Piece | null = null;
  private flashRows: FlashRow[] = [];
  private frame = 0;
  private lastDropAt = 0;
  private lastAgentMoveAt = 0;
  private humanControlUntil = 0;
  private inkRgb = "17, 17, 17";
  private isDark = false;
  private hoverCol = -1;
  private hoverRow = -1;
  private lastNudgeAt = 0;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas 2D is not available");
    }

    this.canvas = canvas;
    this.context = context;
    this.updateTheme();
    this.resize();
    this.syncAnimation();

    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    window.addEventListener("pointerdown", this.onPointerDown, { passive: true });
    window.addEventListener("keydown", this.onKeyDown);
    document.addEventListener("pointerout", this.onPointerOut);
    document.addEventListener("visibilitychange", this.syncAnimation);
    this.motionQuery.addEventListener("change", this.onMotionChange);

    this.themeObserver = new MutationObserver(this.onRootAttributeChange);
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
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
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("keydown", this.onKeyDown);
    document.removeEventListener("pointerout", this.onPointerOut);
    document.removeEventListener("visibilitychange", this.syncAnimation);
    this.motionQuery.removeEventListener("change", this.onMotionChange);
    this.themeObserver.disconnect();
    this.resizeObserver?.disconnect();
  }

  private isMotionReduced(): boolean {
    return (
      this.motionQuery.matches ||
      document.documentElement.classList.contains("a11y-reduce-motion")
    );
  }

  private onRootAttributeChange = () => {
    this.updateTheme();
    this.syncAnimation();
    this.draw(performance.now());
  };

  private updateTheme = () => {
    this.isDark = document.documentElement.dataset.theme === "dark";
    this.inkRgb =
      getComputedStyle(document.documentElement).getPropertyValue("--field-rgb").trim() ||
      (this.isDark ? "250, 250, 250" : "17, 17, 17");

    if (this.isMotionReduced()) {
      this.draw(performance.now());
    }
  };

  private resize = () => {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : null;
    const nextWidth = Math.round(rect ? rect.width : window.innerWidth);
    const nextHeight = Math.round(rect ? rect.height : window.innerHeight);
    if (nextWidth === this.width && nextHeight === this.height && this.grid.length > 0) {
      return;
    }

    this.width = nextWidth;
    this.height = nextHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);

    this.cellSize = Math.max(24, Math.min(34, Math.round(this.width / 36)));
    this.cols = Math.max(10, Math.floor(this.width / this.cellSize));
    this.rows = Math.max(14, Math.floor(this.height / this.cellSize));
    this.offsetX = Math.floor((this.width - this.cols * this.cellSize) / 2);
    this.offsetY = this.height - this.rows * this.cellSize;

    this.resetBoard();
    this.seedFoundation();
    this.spawnPiece();
    this.draw(performance.now());
  };

  private resetBoard() {
    this.grid = Array.from({ length: this.rows }, () => Array(this.cols).fill(0));
    this.flashRows = [];
  }

  private seedFoundation() {
    const piecesToDrop = Math.max(8, Math.min(18, Math.floor(this.cols * 0.45)));
    for (let i = 0; i < piecesToDrop; i += 1) {
      const base = SHAPES[Math.floor(Math.random() * SHAPES.length)];
      let shape = base.map((row) => [...row]);
      const plan = this.planBestPlacement(shape);
      for (let rot = 0; rot < plan.targetRotation; rot += 1) {
        shape = rotateMatrix(shape);
      }
      if (this.collides(shape, plan.targetX, 0)) continue;
      const landY = this.dropRowFor(shape, plan.targetX, 0);
      for (let r = 0; r < shape.length; r += 1) {
        for (let c = 0; c < shape[r].length; c += 1) {
          if (!shape[r][c]) continue;
          const gy = landY + r;
          const gx = plan.targetX + c;
          if (gy >= 0 && gy < this.rows && gx >= 0 && gx < this.cols) {
            this.grid[gy][gx] = 1;
          }
        }
      }
    }
    for (let r = this.rows - 1; r >= 0; r -= 1) {
      if (this.grid[r].every((cell) => cell === 1)) {
        this.grid[r][Math.floor(this.cols * 0.25)] = 0;
      }
    }
  }

  private collides(shape: Shape, px: number, py: number): boolean {
    for (let r = 0; r < shape.length; r += 1) {
      for (let c = 0; c < shape[r].length; c += 1) {
        if (!shape[r][c]) continue;
        const gx = px + c;
        const gy = py + r;
        if (gx < 0 || gx >= this.cols || gy >= this.rows) {
          return true;
        }
        if (gy >= 0 && this.grid[gy][gx]) {
          return true;
        }
      }
    }
    return false;
  }

  private dropRowFor(shape: Shape, px: number, startY: number): number {
    let y = startY;
    while (!this.collides(shape, px, y + 1)) {
      y += 1;
    }
    return y;
  }

  private planBestPlacement(baseShape: Shape): { targetX: number; targetRotation: number } {
    let bestScore = -Infinity;
    let bestX = Math.floor(this.cols * 0.65);
    let bestRot = 0;
    let shape = baseShape;

    for (let rot = 0; rot < 4; rot += 1) {
      const pieceWidth = shape[0].length;
      for (let x = 0; x <= this.cols - pieceWidth; x += 1) {
        if (this.collides(shape, x, 0)) continue;
        const landY = this.dropRowFor(shape, x, 0);

        let lines = 0;
        let holes = 0;
        let aggregateHeight = 0;

        for (let r = 0; r < this.rows; r += 1) {
          let full = true;
          for (let c = 0; c < this.cols; c += 1) {
            const occupied =
              this.grid[r][c] === 1 ||
              (r >= landY &&
                r < landY + shape.length &&
                c >= x &&
                c < x + pieceWidth &&
                shape[r - landY][c - x] === 1);
            if (!occupied) {
              full = false;
              break;
            }
          }
          if (full) lines += 1;
        }

        for (let c = 0; c < this.cols; c += 1) {
          let seenBlock = false;
          for (let r = 0; r < this.rows; r += 1) {
            const occupied =
              this.grid[r][c] === 1 ||
              (r >= landY &&
                r < landY + shape.length &&
                c >= x &&
                c < x + pieceWidth &&
                shape[r - landY][c - x] === 1);
            if (occupied) {
              if (!seenBlock) {
                aggregateHeight += this.rows - r;
                seenBlock = true;
              }
            } else if (seenBlock) {
              holes += 1;
            }
          }
        }

        const rightPreference = x > this.cols * 0.42 ? 0.35 : 0;
        const score = lines * 4.5 - holes * 2.1 - aggregateHeight * 0.14 + landY * 0.18 + rightPreference;
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
          bestRot = rot;
        }
      }
      shape = rotateMatrix(shape);
    }

    return { targetX: bestX, targetRotation: bestRot };
  }

  private spawnPiece() {
    const base = SHAPES[Math.floor(Math.random() * SHAPES.length)];
    const shape = base.map((row) => [...row]);
    const plan = this.planBestPlacement(shape);
    const startX = Math.max(
      0,
      Math.min(this.cols - shape[0].length, Math.floor(this.cols * 0.58) + Math.floor(Math.random() * 5 - 2))
    );

    this.active = {
      shape,
      x: startX,
      y: -1,
      targetX: plan.targetX,
      targetRotation: plan.targetRotation,
      rotationsDone: 0,
    };

    if (this.collides(shape, this.active.x, 0)) {
      this.trimTopRows();
    }
  }

  private trimTopRows() {
    const keepFrom = Math.max(0, this.rows - Math.floor(this.rows * 0.25));
    for (let r = 0; r < keepFrom; r += 1) {
      this.grid[r].fill(0);
    }
  }

  private lockPiece(now: number) {
    if (!this.active) return;
    const { shape, x, y } = this.active;

    for (let r = 0; r < shape.length; r += 1) {
      for (let c = 0; c < shape[r].length; c += 1) {
        if (!shape[r][c]) continue;
        const gy = y + r;
        const gx = x + c;
        if (gy >= 0 && gy < this.rows && gx >= 0 && gx < this.cols) {
          this.grid[gy][gx] = 1;
        }
      }
    }

    const cleared: number[] = [];
    for (let r = this.rows - 1; r >= 0; r -= 1) {
      if (this.grid[r].every((cell) => cell === 1)) {
        cleared.push(r);
      }
    }

    if (cleared.length > 0) {
      for (const row of cleared) {
        this.flashRows.push({ row, startedAt: now });
      }
      for (let i = cleared.length - 1; i >= 0; i -= 1) {
        this.grid.splice(cleared[i], 1);
        this.grid.unshift(Array(this.cols).fill(0));
      }
    }

    const maxStackTop = Math.floor(this.rows * 0.52);
    const hasHighBlock = this.grid[maxStackTop]?.some((cell) => cell === 1);
    if (hasHighBlock) {
      this.grid.pop();
      this.grid.unshift(Array(this.cols).fill(0));
    }

    this.spawnPiece();
  }

  private tryRotateActive() {
    if (!this.active) return;
    const rotated = rotateMatrix(this.active.shape);
    for (const kick of [0, -1, 1, -2, 2]) {
      if (!this.collides(rotated, this.active.x + kick, this.active.y)) {
        this.active.shape = rotated;
        this.active.x += kick;
        return;
      }
    }
  }

  private tryMoveActive(dx: number) {
    if (!this.active) return;
    if (!this.collides(this.active.shape, this.active.x + dx, this.active.y)) {
      this.active.x += dx;
    }
  }

  private hardDropActive(now: number) {
    if (!this.active) return;
    this.active.y = this.dropRowFor(this.active.shape, this.active.x, this.active.y);
    this.lockPiece(now);
    this.lastDropAt = now;
  }

  private isOnActivePiece(col: number, row: number): boolean {
    if (!this.active) return false;
    const { shape, x, y } = this.active;
    const localR = row - y;
    const localC = col - x;
    return (
      localR >= 0 &&
      localR < shape.length &&
      localC >= 0 &&
      localC < shape[localR].length &&
      shape[localR][localC] === 1
    );
  }

  private isOnSettledBlock(col: number, row: number): boolean {
    return row >= 0 && row < this.rows && col >= 0 && col < this.cols && this.grid[row][col] === 1;
  }

  private pointerCell(event: PointerEvent): { col: number; row: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    const col = Math.floor((localX - this.offsetX) / this.cellSize);
    const row = Math.floor((localY - this.offsetY) / this.cellSize);
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) {
      return null;
    }
    return { col, row };
  }

  private onPointerMove = (event: PointerEvent) => {
    if (this.isMotionReduced()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("a, button, input, textarea, select, header, .a11y-widget")) {
      this.hoverCol = -1;
      this.hoverRow = -1;
      return;
    }

    const cell = this.pointerCell(event);
    if (!cell) {
      this.hoverCol = -1;
      this.hoverRow = -1;
      return;
    }

    this.hoverCol = cell.col;
    this.hoverRow = cell.row;

    const now = performance.now();
    if (this.active && this.isOnActivePiece(cell.col, cell.row) && now - this.lastNudgeAt > 110) {
      this.lastNudgeAt = now;
      this.humanControlUntil = now + 2000;
      const pieceCenter = this.active.x + (this.active.shape[0].length - 1) / 2;
      const dx = cell.col <= pieceCenter ? 1 : -1;
      this.tryMoveActive(dx);
    }
  };

  private onPointerDown = (event: PointerEvent) => {
    if (this.isMotionReduced()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("a, button, input, textarea, select, header, .a11y-widget")) {
      return;
    }

    const cell = this.pointerCell(event);
    if (!cell || (!this.isOnActivePiece(cell.col, cell.row) && !this.isOnSettledBlock(cell.col, cell.row))) {
      return;
    }

    const now = performance.now();
    this.humanControlUntil = now + 2600;
    if (event.detail >= 2) {
      this.hardDropActive(now);
    } else if (this.isOnActivePiece(cell.col, cell.row)) {
      this.tryRotateActive();
    }
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (this.isMotionReduced()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, textarea, select")) {
      return;
    }

    const now = performance.now();
    if (event.key === "ArrowLeft") {
      this.humanControlUntil = now + 3200;
      this.tryMoveActive(-1);
    } else if (event.key === "ArrowRight") {
      this.humanControlUntil = now + 3200;
      this.tryMoveActive(1);
    } else if (event.key === "ArrowUp") {
      this.humanControlUntil = now + 3200;
      this.tryRotateActive();
    } else if (event.key === "ArrowDown" && this.active) {
      this.humanControlUntil = now + 3200;
      if (!this.collides(this.active.shape, this.active.x, this.active.y + 1)) {
        this.active.y += 1;
      }
    } else if (event.code === "Space" && !target?.closest("a, button")) {
      event.preventDefault();
      this.humanControlUntil = now + 3200;
      this.hardDropActive(now);
    }
  };

  private onPointerOut = (event: PointerEvent) => {
    if (!event.relatedTarget) {
      this.hoverCol = -1;
      this.hoverRow = -1;
    }
  };

  private onMotionChange = () => {
    this.syncAnimation();
    this.draw(performance.now());
  };

  private syncAnimation = () => {
    cancelAnimationFrame(this.frame);
    if (!this.isMotionReduced() && !document.hidden) {
      this.frame = requestAnimationFrame(this.animate);
    }
  };

  private animate = (time: number) => {
    this.stepSimulation(time);
    this.draw(time);
    this.frame = requestAnimationFrame(this.animate);
  };

  private stepSimulation(time: number) {
    if (!this.active) {
      this.spawnPiece();
      return;
    }

    if (time > this.humanControlUntil && time - this.lastAgentMoveAt > 170) {
      this.lastAgentMoveAt = time;
      if (this.active.rotationsDone < this.active.targetRotation) {
        this.tryRotateActive();
        this.active.rotationsDone += 1;
      } else if (this.active.x < this.active.targetX) {
        this.tryMoveActive(1);
      } else if (this.active.x > this.active.targetX) {
        this.tryMoveActive(-1);
      }
    }

    if (time - this.lastDropAt > 440) {
      this.lastDropAt = time;
      if (!this.collides(this.active.shape, this.active.x, this.active.y + 1)) {
        this.active.y += 1;
      } else {
        this.lockPiece(time);
      }
    }
  }

  private drawCell(col: number, row: number, fillAlpha: number, strokeAlpha: number, innerDot: boolean) {
    const ctx = this.context;
    const x = this.offsetX + col * this.cellSize;
    const y = this.offsetY + row * this.cellSize;
    const size = this.cellSize;
    const pad = 2;

    if (fillAlpha > 0) {
      ctx.fillStyle = `rgba(${this.inkRgb}, ${fillAlpha.toFixed(3)})`;
      ctx.fillRect(x + pad, y + pad, size - pad * 2, size - pad * 2);
    }

    if (strokeAlpha > 0) {
      ctx.strokeStyle = `rgba(${this.inkRgb}, ${strokeAlpha.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + pad + 0.5, y + pad + 0.5, size - pad * 2 - 1, size - pad * 2 - 1);
    }

    if (innerDot) {
      const inner = Math.max(4, Math.floor(size * 0.24));
      const offset = Math.floor((size - inner) / 2);
      ctx.fillStyle = `rgba(${this.inkRgb}, ${(strokeAlpha * 0.85).toFixed(3)})`;
      ctx.fillRect(x + offset, y + offset, inner, inner);
    }
  }

  private draw(time: number) {
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);

    const gridLineAlpha = this.isDark ? 0.024 : 0.02;
    ctx.strokeStyle = `rgba(${this.inkRgb}, ${gridLineAlpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= this.cols; c += 1) {
      const x = this.offsetX + c * this.cellSize + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let r = 0; r <= this.rows; r += 1) {
      const y = this.offsetY + r * this.cellSize + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    const settledFill = this.isDark ? 0.052 : 0.036;
    const settledStroke = this.isDark ? 0.115 : 0.09;

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        if (this.grid[r][c]) {
          const hovered = c === this.hoverCol && r === this.hoverRow;
          this.drawCell(
            c,
            r,
            hovered ? settledFill * 2.3 : settledFill,
            hovered ? settledStroke * 2.1 : settledStroke,
            true
          );
        }
      }
    }

    this.flashRows = this.flashRows.filter((item) => time - item.startedAt < 420);
    for (const item of this.flashRows) {
      const progress = (time - item.startedAt) / 420;
      const alpha = (1 - progress) * (this.isDark ? 0.16 : 0.12);
      ctx.fillStyle = `rgba(${this.inkRgb}, ${alpha.toFixed(3)})`;
      ctx.fillRect(this.offsetX, this.offsetY + item.row * this.cellSize, this.cols * this.cellSize, this.cellSize);
    }

    if (this.active) {
      const { shape, x, y } = this.active;
      const ghostY = this.dropRowFor(shape, x, y);
      const ghostStroke = this.isDark ? 0.085 : 0.07;
      const activeFill = this.isDark ? 0.095 : 0.07;
      const activeStroke = this.isDark ? 0.23 : 0.19;

      if (ghostY !== y) {
        for (let r = 0; r < shape.length; r += 1) {
          for (let c = 0; c < shape[r].length; c += 1) {
            if (!shape[r][c]) continue;
            if (ghostY + r >= 0) {
              this.drawCell(x + c, ghostY + r, 0, ghostStroke, false);
            }
          }
        }
      }

      for (let r = 0; r < shape.length; r += 1) {
        for (let c = 0; c < shape[r].length; c += 1) {
          if (!shape[r][c]) continue;
          if (y + r >= 0) {
            this.drawCell(x + c, y + r, activeFill, activeStroke, true);
          }
        }
      }
    }
  }
}
