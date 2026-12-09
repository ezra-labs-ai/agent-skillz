interface Dot {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  phase: number;
}

interface Pulse {
  x: number;
  y: number;
  startedAt: number;
}

export class DotField {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly themeObserver: MutationObserver;
  private dots: Dot[] = [];
  private pulses: Pulse[] = [];
  private width = 0;
  private height = 0;
  private frame = 0;
  private dotColor = "17, 17, 17";
  private pointer = { x: 0, y: 0, active: false };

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
    document.addEventListener("pointerout", this.onPointerOut);
    document.addEventListener("visibilitychange", this.syncAnimation);
    this.motionQuery.addEventListener("change", this.onMotionChange);

    this.themeObserver = new MutationObserver(this.updateTheme);
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerdown", this.onPointerDown);
    document.removeEventListener("pointerout", this.onPointerOut);
    document.removeEventListener("visibilitychange", this.syncAnimation);
    this.motionQuery.removeEventListener("change", this.onMotionChange);
    this.themeObserver.disconnect();
  }

  private updateTheme = () => {
    this.dotColor = getComputedStyle(document.documentElement)
      .getPropertyValue("--dot-rgb")
      .trim();

    if (this.motionQuery.matches) {
      this.draw(0);
    }
  };

  private resize = () => {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const spacing = Math.max(28, Math.sqrt((this.width * this.height) / 1350));
    const columns = Math.ceil(this.width / spacing) + 3;
    const rows = Math.ceil(this.height / spacing) + 3;
    const offsetX = (this.width - (columns - 1) * spacing) / 2;
    const offsetY = (this.height - (rows - 1) * spacing) / 2;

    this.dots = [];
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const x = offsetX + column * spacing;
        const y = offsetY + row * spacing;
        this.dots.push({ baseX: x, baseY: y, x, y, phase: Math.random() * Math.PI * 2 });
      }
    }

    this.draw(performance.now());
  };

  private onPointerMove = (event: PointerEvent) => {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.pointer.active = true;
  };

  private onPointerDown = (event: PointerEvent) => {
    if (this.motionQuery.matches) {
      return;
    }

    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.pointer.active = true;
    this.pulses.push({ x: event.clientX, y: event.clientY, startedAt: performance.now() });

    if (this.pulses.length > 4) {
      this.pulses.shift();
    }
  };

  private onPointerOut = (event: PointerEvent) => {
    if (!event.relatedTarget) {
      this.pointer.active = false;
    }
  };

  private onMotionChange = () => {
    this.pointer.active = false;
    this.pulses = [];
    this.dots.forEach((dot) => {
      dot.x = dot.baseX;
      dot.y = dot.baseY;
    });
    this.syncAnimation();
    this.draw(0);
  };

  private syncAnimation = () => {
    cancelAnimationFrame(this.frame);

    if (!this.motionQuery.matches && !document.hidden) {
      this.frame = requestAnimationFrame(this.animate);
    }
  };

  private animate = (time: number) => {
    this.draw(time);
    this.frame = requestAnimationFrame(this.animate);
  };

  private draw(time: number) {
    this.context.clearRect(0, 0, this.width, this.height);
    const reducedMotion = this.motionQuery.matches;
    const influenceRadius = Math.min(180, Math.max(115, this.width * 0.14));
    this.pulses = this.pulses.filter((pulse) => time - pulse.startedAt < 1300);

    for (const dot of this.dots) {
      const driftX = reducedMotion ? 0 : Math.sin(time * 0.00035 + dot.phase) * 2.2;
      const driftY = reducedMotion ? 0 : Math.cos(time * 0.00028 + dot.phase) * 2.2;
      let targetX = dot.baseX + driftX;
      let targetY = dot.baseY + driftY;
      let energy = 0;

      if (this.pointer.active && !reducedMotion) {
        const deltaX = targetX - this.pointer.x;
        const deltaY = targetY - this.pointer.y;
        const distance = Math.hypot(deltaX, deltaY) || 1;

        if (distance < influenceRadius) {
          const force = 1 - distance / influenceRadius;
          const displacement = force * force * 32;
          targetX += (deltaX / distance) * displacement;
          targetY += (deltaY / distance) * displacement;
          energy = force;
        }
      }

      for (const pulse of this.pulses) {
        const progress = (time - pulse.startedAt) / 1300;
        const radius = progress * 300;
        const deltaX = targetX - pulse.x;
        const deltaY = targetY - pulse.y;
        const distance = Math.hypot(deltaX, deltaY) || 1;
        const band = Math.abs(distance - radius);

        if (band < 55) {
          const force = (1 - band / 55) * (1 - progress);
          targetX += (deltaX / distance) * force * 26;
          targetY += (deltaY / distance) * force * 26;
          energy = Math.max(energy, force);
        }
      }

      if (reducedMotion) {
        dot.x = targetX;
        dot.y = targetY;
      } else {
        dot.x += (targetX - dot.x) * 0.14;
        dot.y += (targetY - dot.y) * 0.14;
      }

      const radius = 1 + energy * 1.7;
      const alpha = 0.2 + energy * 0.65;
      this.context.beginPath();
      this.context.fillStyle = `rgba(${this.dotColor}, ${alpha})`;
      this.context.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
      this.context.fill();
    }
  }
}
