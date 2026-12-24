/** The synthwave background: a sun and hills on the horizon, and a grid that moves towards the viewer. */

const SKY = '#12062b';
const DEFAULT_TINT = '#ff5cab';
const STEP = 0.42;
const COLUMNS = 22;
const ROWS = 24;
const WAVE_SECONDS = 1.6;

interface Layer { image: HTMLCanvasElement; width: number; height: number }
interface Star { x: number; y: number; size: number; phase: number }
interface Wave { x: number; z: number; age: number }

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** The same numbers on every visit, so that the hills and stars stay put. */
function randomFrom(seed: number) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

export class Scene {
  private context: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private scale = 1;
  private sun!: Layer & { radius: number };
  private hills!: Layer;
  private stars: Star[] = [];
  private waves: Wave[] = [];
  private tint = rgb(DEFAULT_TINT);
  private color = rgb(DEFAULT_TINT);
  private horizon = 0; // from the top of the page
  private tall = true;
  private moving = false;
  private frame = 0;
  private lastTime = 0;
  private time = 0;
  private pointer: { x: number; y: number } | null = null;
  private hill = { x: 0, z: 2, height: 0 };

  constructor(private canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d')!;
  }

  resize(): void {
    this.scale = Math.min(devicePixelRatio || 1, 1.5);
    this.width = innerWidth;
    this.height = innerHeight;
    this.canvas.width = this.width * this.scale;
    this.canvas.height = this.height * this.scale;
    const random = randomFrom(9);
    this.sun = this.paintSun();
    this.stars = Array.from({ length: Math.round(this.width / 9) }, () =>
      ({ x: random() * this.width, y: random() * 620, size: random() * 1.3 + 0.4, phase: random() * 6 }));
    this.hills = this.paintHills(random);
    this.drawIfStill();
  }

  /** Puts the horizon at a height on the page. The big sun and hills are for the Mix page. */
  setHorizon(pageY: number, tall: boolean): void {
    this.horizon = pageY;
    this.tall = tall;
    this.drawIfStill();
  }

  setTint(hex: string | null): void {
    this.tint = rgb(hex ?? DEFAULT_TINT);
    this.drawIfStill();
  }

  setMoving(moving: boolean): void {
    this.moving = moving;
    cancelAnimationFrame(this.frame);
    this.lastTime = 0;
    if (moving) this.frame = requestAnimationFrame(this.step);
    else this.draw(0);
  }

  setPointer(pointer: { x: number; y: number } | null): void {
    this.pointer = pointer;
  }

  drawIfStill(): void {
    if (!this.moving) this.draw(0);
  }

  /** Sends a ripple over the grid, from the pointer or the middle. */
  ripple(x = this.width / 2, y?: number): void {
    if (!this.moving) return;
    const { top, depth } = this.floor();
    const from = y ?? top + depth * 0.4;
    if (from < top + 8) return;
    const z = depth / (from - top);
    this.waves = [...this.waves.slice(-3), { x: (x - this.width / 2) * z / depth, z, age: 0 }];
  }

  private step = (now: number) => {
    const seconds = this.lastTime ? Math.min(0.05, (now - this.lastTime) / 1000) : 0.016;
    this.lastTime = now;
    this.time += seconds;
    for (const wave of this.waves) wave.age += seconds;
    this.waves = this.waves.filter(w => w.age < WAVE_SECONDS);
    this.draw(seconds);
    this.frame = requestAnimationFrame(this.step);
  };

  private floor() {
    const top = Math.max(this.horizon - scrollY, -240);
    return { top, depth: Math.max(200, this.height - top) };
  }

  private paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): Layer {
    const image = document.createElement('canvas');
    image.width = Math.ceil(width * this.scale);
    image.height = Math.ceil(height * this.scale);
    const c = image.getContext('2d')!;
    c.scale(this.scale, this.scale);
    draw(c);
    return { image, width, height };
  }

  private paintSun() {
    const radius = Math.min(this.width * 0.3, this.height * 0.36, 300);
    const size = radius * 3, middle = size / 2;
    const layer = this.paint(size, size, c => {
      const glow = c.createRadialGradient(middle, middle, radius * 0.8, middle, middle, middle);
      glow.addColorStop(0, 'rgba(255,80,150,.5)');
      glow.addColorStop(1, 'rgba(255,80,150,0)');
      c.fillStyle = glow;
      c.fillRect(0, 0, size, size);
      const fill = c.createLinearGradient(0, middle - radius, 0, middle + radius * 0.8);
      fill.addColorStop(0, '#ffe06b');
      fill.addColorStop(0.45, '#ff9a4d');
      fill.addColorStop(1, '#ff3d94');
      c.beginPath();
      c.rect(0, 0, size, size);
      for (let i = 0; i < 8; i++) c.rect(0, middle + radius * (i * 0.14 - 0.12), size, radius * (0.018 + i * 0.011));
      c.clip('evenodd');
      c.beginPath();
      c.arc(middle, middle, radius, 0, Math.PI * 2);
      c.fillStyle = fill;
      c.fill();
    });
    return { ...layer, radius };
  }

  private paintHills(random: () => number): Layer {
    const width = this.width + 80, height = 170;
    const ranges = [
      { peak: 150, fill: '#3a1467', edge: '#a23fae', count: Math.max(3, Math.round(this.width / 150)) },
      { peak: 92, fill: '#210c49', edge: '#ff5cab', count: Math.max(5, Math.round(this.width / 90)) },
    ];
    return this.paint(width, height, c => {
      for (const { peak, fill, edge, count } of ranges) {
        const points = Array.from({ length: count * 2 + 1 }, (_, i) =>
          [i / (count * 2) * width, height - (i % 2 ? 0.55 + random() * 0.45 : 0.1 + random() * 0.28) * peak] as const);
        const ridge = new Path2D();
        points.forEach(([x, y], i) => i ? ridge.lineTo(x, y) : ridge.moveTo(x, y));
        const body = new Path2D(ridge);
        body.lineTo(width, height);
        body.lineTo(0, height);
        c.fillStyle = fill;
        c.fill(body);
        const slopes = new Path2D();
        points.forEach(([x, y], i) => {
          if (i % 2 === 0) return;
          for (const shift of [16, -26]) {
            slopes.moveTo(x, y);
            slopes.lineTo(x + shift, height);
          }
        });
        c.strokeStyle = edge;
        c.globalAlpha = 0.25;
        c.stroke(slopes);
        c.globalAlpha = 0.85;
        c.lineWidth = 1.5;
        c.stroke(ridge);
        c.globalAlpha = 1;
      }
    });
  }

  private draw(seconds: number): void {
    if (!this.sun) return;
    const { top, depth } = this.floor();
    const lean = this.moving && this.pointer ? this.pointer.x / this.width - 0.5 : 0;
    this.color = this.color.map((v, i) => seconds ? v + (this.tint[i]! - v) * Math.min(1, seconds * 4) : this.tint[i]!);
    const color = this.color.map(Math.round).join();
    const c = this.context;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.fillStyle = SKY;
    c.fillRect(0, 0, this.width, this.height);
    if (top > 0) this.drawSky(top, lean);
    this.drawGrid(top, depth, lean, color);
    if (top > -90) this.drawHorizon(top, color);
  }

  private drawSky(top: number, lean: number): void {
    const c = this.context, { width, sun, hills, tall } = this;
    const sky = c.createLinearGradient(0, top - 560, 0, top);
    sky.addColorStop(0, SKY);
    sky.addColorStop(0.6, '#35105f');
    sky.addColorStop(1, '#8c1f78');
    c.fillStyle = sky;
    c.fillRect(0, 0, width, top);
    c.fillStyle = '#fff';
    for (const star of this.stars) {
      const y = top - 620 + star.y;
      if (y < 0 || y > top - 90) continue;
      c.globalAlpha = 0.35 + 0.35 * Math.sin(this.time * 3 + star.phase);
      c.fillRect(star.x - lean * 8, y, star.size, star.size);
    }
    c.globalAlpha = 1;
    c.save();
    c.beginPath();
    c.rect(0, 0, width, top);
    c.clip();
    const narrow = width < 860;
    const zoom = tall ? 1 : Math.min(1, 105 / sun.radius);
    const x = width * (tall ? (narrow ? 0.62 : 0.72) : narrow ? 0.98 : 0.84);
    c.drawImage(sun.image, x - sun.width * zoom / 2 - lean * 22, top - sun.height * zoom / 2 - sun.radius * zoom * (tall ? 0.42 : 0.2), sun.width * zoom, sun.height * zoom);
    if (!tall) { // keeps the page title readable
      const shade = c.createLinearGradient(0, 0, width, 0);
      shade.addColorStop(0, 'rgba(18,6,43,.8)');
      shade.addColorStop(0.6, 'rgba(18,6,43,.62)');
      shade.addColorStop(1, 'rgba(18,6,43,0)');
      c.fillStyle = shade;
      c.fillRect(0, 0, width, top);
    }
    const hillHeight = tall ? hills.height : 46;
    c.drawImage(hills.image, -40 - lean * 36, top - hillHeight, hills.width, hillHeight);
    c.restore();
  }

  private lift(x: number, z: number): number {
    const distance = (x - this.hill.x) ** 2 + (z - this.hill.z) ** 2;
    let lift = distance < 4 ? this.hill.height * Math.exp(-distance * 2.6) : 0;
    for (const wave of this.waves) {
      const edge = Math.hypot(x - wave.x, z - wave.z) - wave.age * 4;
      if (Math.abs(edge) < 1) lift += 0.16 * Math.exp(-(edge ** 2) * 9) * (1 - wave.age / WAVE_SECONDS);
    }
    return lift;
  }

  private drawGrid(top: number, depth: number, lean: number, color: string): void {
    const c = this.context, middle = this.width / 2, pointer = this.moving ? this.pointer : null;
    const overFloor = !!pointer && pointer.y > top + 6;
    if (pointer && overFloor) {
      const z = Math.min(depth / (pointer.y - top), 9);
      this.hill.z += (z - this.hill.z) * 0.14;
      this.hill.x += ((pointer.x - middle) * z / depth - this.hill.x) * 0.14;
    }
    this.hill.height += ((overFloor ? 0.17 : 0) - this.hill.height) * 0.08;

    const spread = 1 + Math.max(0, this.width / depth - 1.4) * 0.35;
    const offset = (this.time * 0.9) % STEP;
    const rows = Array.from({ length: ROWS }, (_, j) => {
      const z = 0.72 + j * STEP - offset + (j > 10 ? (j - 10) ** 2 * 0.05 : 0);
      const points = Array.from({ length: COLUMNS * 2 + 1 }, (_, i) => {
        const x = (i - COLUMNS) * STEP * spread;
        return [middle + x * depth / z - lean * 30 / z, top + (1 - this.lift(x, z)) * depth / z] as const;
      });
      return { z, points };
    });
    c.lineJoin = 'round';
    for (const glow of [true, false]) {
      c.lineWidth = glow ? 4 : 1.3;
      for (const { z, points } of rows) {
        c.strokeStyle = `rgba(${color},${(glow ? 0.1 : 0.75) * Math.min(1, 2.6 / z)})`;
        c.beginPath();
        points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
        c.stroke();
      }
      c.strokeStyle = `rgba(${color},${glow ? 0.08 : 0.5})`;
      c.beginPath();
      for (let i = 0; i <= COLUMNS * 2; i++) {
        rows.forEach(({ points }, j) => j ? c.lineTo(...points[i]!) : c.moveTo(...points[i]!));
      }
      c.stroke();
    }
  }

  private drawHorizon(top: number, color: string): void {
    const c = this.context;
    const fade = c.createLinearGradient(0, top, 0, top + 120);
    fade.addColorStop(0, SKY);
    fade.addColorStop(0.5, 'rgba(18,6,43,.93)');
    fade.addColorStop(1, 'rgba(18,6,43,0)');
    c.fillStyle = fade;
    c.fillRect(0, top, this.width, 120);
    c.fillStyle = `rgba(${color},.35)`;
    c.fillRect(0, top - 2, this.width, 6);
    c.fillStyle = '#ffe3f2';
    c.fillRect(0, top - 1, this.width, 2);
  }
}
