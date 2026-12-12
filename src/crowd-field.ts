const SVG_NS = "http://www.w3.org/2000/svg";

const CHEERING_MARKUP =
  '<rect x="2" y="2" width="2" height="2" fill="#fff"/>' +
  '<rect x="8" y="2" width="2" height="2" fill="#fff"/>' +
  '<rect x="4" y="4" width="4" height="4" fill="#888"/>' +
  '<rect x="5" y="6" width="2" height="1" fill="#000"/>' +
  '<rect x="3" y="8" width="6" height="6" fill="#fff"/>';

const SEATED_MARKUP =
  '<rect x="4" y="5" width="4" height="4" fill="#555"/>' +
  '<rect x="5" y="6" width="2" height="1" fill="#222"/>' +
  '<rect x="2" y="9" width="8" height="5" fill="#aaa"/>';

interface SeatCell {
  row: number;
  col: number;
  el: HTMLDivElement;
  svg: SVGSVGElement;
  cheering: boolean;
}

export class CrowdField {
  private readonly container: HTMLElement;
  private readonly motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly rootObserver: MutationObserver;
  private readonly rows = 12;
  private readonly cols = 32;
  private readonly seats: SeatCell[] = [];

  private hoverSource: { row: number; col: number } | null = null;
  private hoverTimer: number | null = null;
  private waveFrame = 0;
  private waveStartedAt: number | null = null;
  private isMouseDown = false;

  constructor(container: HTMLElement) {
    this.container = container;
    this.buildGrid();

    this.container.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    this.container.addEventListener("mouseleave", this.onMouseLeave);
    this.container.addEventListener("click", this.onClick);
    this.motionQuery.addEventListener("change", this.onMotionChange);

    this.rootObserver = new MutationObserver(this.onMotionChange);
    this.rootObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }

  destroy() {
    if (this.hoverTimer !== null) window.clearTimeout(this.hoverTimer);
    cancelAnimationFrame(this.waveFrame);
    this.container.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    this.container.removeEventListener("mouseleave", this.onMouseLeave);
    this.container.removeEventListener("click", this.onClick);
    this.motionQuery.removeEventListener("change", this.onMotionChange);
    this.rootObserver.disconnect();
    this.container.replaceChildren();
  }

  private isMotionReduced(): boolean {
    return (
      this.motionQuery.matches ||
      document.documentElement.classList.contains("a11y-reduce-motion")
    );
  }

  private buildGrid() {
    const grid = document.createElement("div");
    grid.className = "crowd-grid";

    for (let r = 0; r < this.rows; r += 1) {
      const rowEl = document.createElement("div");
      rowEl.className = r === 4 || r === 8 ? "crowd-row crowd-row-aisle" : "crowd-row";

      for (let c = 0; c < this.cols; c += 1) {
        const seatEl = document.createElement("div");
        seatEl.className = "crowd-seat";

        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("width", "12");
        svg.setAttribute("height", "16");
        svg.setAttribute("viewBox", "0 0 12 16");
        svg.setAttribute("fill", "none");
        svg.setAttribute("shape-rendering", "crispEdges");
        svg.innerHTML = SEATED_MARKUP;

        seatEl.appendChild(svg);
        seatEl.addEventListener("mouseenter", () => this.handleHover(r, c));
        seatEl.addEventListener("mousemove", () => {
          if (this.isMouseDown) this.handleHover(r, c);
        });

        rowEl.appendChild(seatEl);
        this.seats.push({ row: r, col: c, el: seatEl, svg, cheering: false });
      }

      grid.appendChild(rowEl);
    }

    this.container.replaceChildren(grid);
  }

  private setSeatCheering(seat: SeatCell, next: boolean) {
    if (seat.cheering === next) return;
    seat.cheering = next;
    seat.el.classList.toggle("is-cheering", next);
    seat.svg.innerHTML = next ? CHEERING_MARKUP : SEATED_MARKUP;
  }

  private render(now = performance.now()) {
    if (this.isMotionReduced()) {
      for (const seat of this.seats) {
        this.setSeatCheering(seat, false);
      }
      return;
    }

    let waveCol: number | null = null;
    if (this.waveStartedAt !== null) {
      const elapsedSec = (now - this.waveStartedAt) / 1000;
      const speedColsPerSec = 9; // slow, calm sweep across 32 columns
      waveCol = -3.5 + elapsedSec * speedColsPerSec;
      if (waveCol > this.cols + 5) {
        this.waveStartedAt = null;
        waveCol = null;
      }
    }

    for (const seat of this.seats) {
      let cheering = false;

      if (this.hoverSource) {
        const dr = seat.row - this.hoverSource.row;
        const dc = seat.col - this.hoverSource.col;
        if (Math.sqrt(dr * dr + dc * dc) < 4) {
          cheering = true;
        }
      }

      if (!cheering && waveCol !== null) {
        const slantedCol = waveCol - seat.row * 0.22;
        if (Math.abs(seat.col - slantedCol) < 3.2) {
          cheering = true;
        }
      }

      this.setSeatCheering(seat, cheering);
    }
  }

  private stepWave = (now: number) => {
    this.render(now);
    if (this.waveStartedAt !== null && !this.isMotionReduced()) {
      this.waveFrame = requestAnimationFrame(this.stepWave);
    } else {
      this.waveFrame = 0;
    }
  };

  private handleHover(row: number, col: number) {
    if (this.isMotionReduced()) return;
    this.hoverSource = { row, col };
    this.render();

    if (this.hoverTimer !== null) window.clearTimeout(this.hoverTimer);
    this.hoverTimer = window.setTimeout(() => {
      if (this.hoverSource && this.hoverSource.row === row && this.hoverSource.col === col) {
        this.hoverSource = null;
        this.render();
      }
    }, 520);
  }

  private onClick = () => {
    if (this.isMotionReduced()) return;
    this.waveStartedAt = performance.now();
    if (!this.waveFrame) {
      this.waveFrame = requestAnimationFrame(this.stepWave);
    }
  };

  private onMouseDown = () => {
    this.isMouseDown = true;
  };

  private onMouseUp = () => {
    this.isMouseDown = false;
  };

  private onMouseLeave = () => {
    this.isMouseDown = false;
    this.hoverSource = null;
    if (this.hoverTimer !== null) {
      window.clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
    }
    this.render();
  };

  private onMotionChange = () => {
    if (this.isMotionReduced()) {
      this.hoverSource = null;
      this.waveStartedAt = null;
      cancelAnimationFrame(this.waveFrame);
      this.waveFrame = 0;
    }
    this.render();
  };
}
