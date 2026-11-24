import type { ScrollProgress } from "../scene/scroll-progress";
import { WaterOverlay, type DropData } from "../scene/water";
import type { Showroom } from "../showroom";

/**
 * Reproductor de la secuencia pre-renderizada (la técnica de las páginas de
 * producto de Apple): en vez de dibujar el 3D, muestra el cuadro que
 * corresponde al scroll en un canvas 2D. Cero trabajo de GPU más allá de
 * pintar una imagen, así anda en cualquier celular.
 *
 * Los cuadros los genera `npm run sequence` con la misma escena 3D. El
 * manifest trae, por cuadro, la matriz de cámara: con eso las gotas del
 * cerámico se siguen dibujando encima, pegadas a la pintura.
 */
type FrameMeta = { vp: number[]; cam: number[] };
type SetManifest = { width: number; height: number; fov: number; frames: FrameMeta[] };
type Segment = { from: string; to: string; start: number; count: number };
export type Manifest = {
  sets: Record<"desktop" | "mobile", SetManifest>;
  segments: Segment[];
  closing: number;
  drops: DropData[];
  /** Giro pre-renderizado del showroom: por color, "after" y "before", `frames` ángulos entre yawMin y yawMax. */
  showroom?: { frames: number; yawMin: number; yawMax: number; colors: string[] };
};

type Options = {
  canvas: HTMLCanvasElement;
  waterCanvas: HTMLCanvasElement;
  stageEl: HTMLElement;
  progress: ScrollProgress;
  reducedMotion: boolean;
  onProgress: (ratio: number) => void;
  showroom?: Showroom;
};

export class SequencePlayer {
  private ctx: CanvasRenderingContext2D;
  private water: WaterOverlay;
  private set!: SetManifest;
  private setName!: "desktop" | "mobile";
  private images: (HTMLImageElement | null)[] = [];
  private current = -1;
  private visible = true;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private cover = { scale: 1, x: 0, y: 0 };
  private lastLights = -1;
  private t0 = performance.now();
  /** Posición de lectura (con decimales): se acerca al cuadro pedido con amortiguación. */
  private pos = -1;
  private lastTime = performance.now();
  private drawnPos = -1;
  /** Cuadros del showroom ya pedidos, por clave "set/color-estado-n". */
  private roomImages = new Map<string, HTMLImageElement | null>();

  constructor(
    private manifest: Manifest,
    private opts: Options,
  ) {
    this.ctx = opts.canvas.getContext("2d", { alpha: false })!;
    this.water = new WaterOverlay(opts.waterCanvas, opts.reducedMotion);
    this.water.setDrops(manifest.drops);
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  private pickSet(): "desktop" | "mobile" {
    return window.innerWidth / window.innerHeight < 0.9 ? "mobile" : "desktop";
  }

  private resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio, 2);
    this.opts.canvas.width = Math.round(this.w * this.dpr);
    this.opts.canvas.height = Math.round(this.h * this.dpr);
    this.water.resize(this.w, this.h, this.dpr);
    const name = this.pickSet();
    if (name !== this.setName) {
      this.setName = name;
      this.set = this.manifest.sets[name];
      this.images = new Array(this.set.frames.length).fill(null);
      void this.preload();
    }
    // Cubre la pantalla sin deformar, igual que object-fit: cover.
    const scale = Math.max(this.w / this.set.width, this.h / this.set.height);
    this.cover = { scale, x: (this.w - this.set.width * scale) / 2, y: (this.h - this.set.height * scale) / 2 };
    this.current = -1;
    this.drawnPos = -1;
  }

  /** Carga el primer cuadro ya, y el resto en orden de aparición, de a varios a la vez. */
  private async preload() {
    const name = this.setName;
    const total = this.images.length;
    let loaded = 0;
    const load = (i: number) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (this.setName === name) this.images[i] = img;
          loaded++;
          this.opts.onProgress(loaded / total);
          this.drawnPos = -1; // fuerza redibujar con el cuadro recién llegado
          resolve();
        };
        img.onerror = () => resolve();
        img.src = `/sequence/${name}/${i}.webp`;
      });
    await load(this.frameFor(this.opts.progress.get())); // el que se ve primero
    const order = Array.from({ length: total }, (_, i) => i);
    const queue = order.filter((i) => !this.images[i]);
    const workers = Array.from({ length: 6 }, async () => {
      while (queue.length && this.setName === name) await load(queue.shift()!);
    });
    await Promise.all(workers);
  }

  /** Mismo tramo y avance que el 3D en vivo, convertido a número de cuadro. */
  private frameFor(s: ReturnType<ScrollProgress["get"]>): number {
    // Después de los servicios solo queda el cierre (el showroom se dibuja aparte).
    if (s.from === "closing" || s.to === "closing" || s.from === "showroom") return this.manifest.closing;
    const from = s.to === "showroom" ? "ppf" : s.from;
    const to = s.to === "showroom" ? "interior" : s.to;
    const k = s.to === "showroom" ? 1 : s.k;
    const seg = this.manifest.segments.find((g) => g.from === from && g.to === to) ?? this.manifest.segments[0];
    return seg.start + Math.round(k * (seg.count - 1));
  }

  /** El cuadro cargado más cercano al pedido, para no mostrar nunca un hueco. */
  private nearestLoaded(i: number): number {
    for (let d = 0; d < this.images.length; d++) {
      if (this.images[i - d]) return i - d;
      if (this.images[i + d]) return i + d;
    }
    return -1;
  }

  private project = (x: number, y: number, z: number) => {
    const f = this.set.frames[this.current];
    if (!f) return null;
    const m = f.vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0) return null;
    const px = ((cx / cw) * 0.5 + 0.5) * this.set.width;
    const py = (-(cy / cw) * 0.5 + 0.5) * this.set.height;
    const dist = Math.hypot(x - f.cam[0], y - f.cam[1], z - f.cam[2]);
    return { x: this.cover.x + px * this.cover.scale, y: this.cover.y + py * this.cover.scale, dist };
  };

  /** Pide (una vez) los cuadros del showroom de un color, en sus dos estados. */
  private roomImage(color: string, state: "after" | "before", i: number): HTMLImageElement | null {
    const key = `${this.setName}/${color}-${state}-${i}`;
    if (!this.roomImages.has(key)) {
      this.roomImages.set(key, null);
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        this.roomImages.set(key, img);
        this.drawnPos = -1;
      };
      img.src = `/sequence/${this.setName}/showroom/${color}-${state}-${i}.webp`;
      // Pide todos los ángulos del color de una, así girar no espera red.
      const room = this.manifest.showroom!;
      for (let n = 0; n < room.frames; n++) {
        for (const st of ["after", "before"] as const) {
          const k = `${this.setName}/${color}-${st}-${n}`;
          if (this.roomImages.has(k)) continue;
          this.roomImages.set(k, null);
          const im = new Image();
          im.onload = () => this.roomImages.set(k, im);
          im.src = `/sequence/${this.setName}/showroom/${color}-${st}-${n}.webp`;
        }
      }
    }
    return this.roomImages.get(key) ?? null;
  }

  private drawShowroom(dt: number): void {
    const room = this.opts.showroom!;
    const meta = this.manifest.showroom!;
    room.update(dt);
    const color = meta.colors.includes(room.look.color) ? room.look.color : meta.colors[0];
    const i = Math.round(((room.yaw - meta.yawMin) / (meta.yawMax - meta.yawMin)) * (meta.frames - 1));
    const after = this.roomImage(color, "after", i);
    if (!after) return;
    const ctx = this.ctx;
    const { scale, x, y } = this.cover;
    const dw = this.set.width * scale;
    const dh = this.set.height * scale;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.filter = "none";
    ctx.fillStyle = "#050506";
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.drawImage(after, x, y, dw, dh);
    const before = room.compare ? this.roomImage(color, "before", i) : null;
    if (before) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, this.w * room.split, this.h);
      ctx.clip();
      ctx.drawImage(before, x, y, dw, dh);
      ctx.restore();
    }
    this.drawnPos = -1; // al salir del showroom, redibuja la secuencia
  }

  tick = (): void => {
    const s = this.opts.progress.get();
    if (s.visible !== this.visible) {
      this.visible = s.visible;
      this.opts.stageEl.style.opacity = s.visible ? "1" : "0";
    }
    if (!this.visible) {
      this.water.clear();
      return;
    }

    if (s.showroom && this.opts.showroom && this.manifest.showroom) {
      const now = performance.now();
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      this.water.clear();
      this.drawShowroom(dt);
      return;
    }

    // Amortiguación: el cuadro mostrado "persigue" al pedido, igual que la cámara del 3D en vivo.
    // Entre dos cuadros vecinos se funde uno sobre otro: el viaje se ve continuo aunque haya 30 por tramo.
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    const want = this.frameFor(s);
    if (this.pos < 0 || this.opts.reducedMotion || Math.abs(want - this.pos) > 40) this.pos = want;
    else this.pos += (want - this.pos) * (1 - Math.exp(-dt * 7));
    if (Math.abs(want - this.pos) < 0.01) this.pos = want;

    const base = Math.floor(this.pos);
    const frac = this.pos - base;
    const a = this.nearestLoaded(base);
    const b = frac > 0.02 && this.images[base + 1] ? base + 1 : -1;
    this.current = Math.round(this.pos) === base + 1 && b >= 0 ? b : a;

    // En el hero el auto "respira": un zoom mínimo, barato, en vez del giro del 3D.
    const breathe = this.opts.reducedMotion ? 0 : s.hero * 0.012 * (1 + Math.sin((now - this.t0) / 2400));
    const lightsChanged = Math.abs(s.lights - this.lastLights) > 0.01;
    if (a >= 0 && (this.pos !== this.drawnPos || breathe > 0 || lightsChanged)) {
      this.drawnPos = this.pos;
      this.lastLights = s.lights;
      const ctx = this.ctx;
      const z = 1 + breathe;
      const { scale, x, y } = this.cover;
      const dw = this.set.width * scale;
      const dh = this.set.height * scale;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = "#050506";
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.save();
      ctx.translate(this.w / 2, this.h / 2);
      ctx.scale(z, z);
      ctx.translate(-this.w / 2, -this.h / 2);
      // Cierre: las luces del estudio se encienden.
      ctx.filter = s.lights > 0 ? `brightness(${1 + s.lights * 0.35})` : "none";
      ctx.drawImage(this.images[a]!, x, y, dw, dh);
      if (b >= 0) {
        ctx.globalAlpha = frac;
        ctx.drawImage(this.images[b]!, x, y, dw, dh);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    if (s.water > 0) {
      const fovPx = (this.set.height / (2 * Math.tan((this.set.fov * Math.PI) / 360))) * this.cover.scale;
      this.water.draw(this.project, fovPx, s.water);
    } else {
      this.water.clear();
    }
  };
}
