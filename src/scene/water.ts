/**
 * El test de agua del cerámico. Cada gota tiene un recorrido sobre la pintura
 * real del auto (puntos 3D calculados con rayos contra el capot al cargar, o
 * leídos del manifest de la secuencia) y en cada frame se proyecta a pantalla:
 * queda pegada a la laca aunque la cámara se mueva. Se dibuja en un canvas 2D
 * encima de la escena. No depende de three.js: quien la usa le pasa cómo
 * proyectar un punto (cámara en vivo, o matriz guardada de un cuadro).
 *
 * Progreso del scroll en la sección (0 a 1):
 *   0.05 a 0.40  las gotas aparecen y se arman como perlas
 *   0.40 a 0.55  quietas, se ve el efecto
 *   0.55 a 1.00  ruedan hacia el frente y se caen del borde
 */
export type DropData = { path: number[][]; r: number; delay: number; speed: number };

/** Proyecta un punto del mundo a píxeles de pantalla; null si queda detrás de la cámara. */
export type Projector = (x: number, y: number, z: number) => { x: number; y: number; dist: number } | null;

/** Píxeles que ocupa un metro a una distancia de 1 m (escala de la lente). */
export type ProjectionScale = number;

const COUNT = 80;
export const DROP_STEP = 0.05; // metros entre puntos del recorrido
const SAMPLES = 18;

/** Arma los recorridos. sample(x, z) devuelve el punto de la pintura bajo (x, z) o null. */
export function buildDrops(sample: (x: number, z: number) => number[] | null): DropData[] {
  let s = 7; // semilla fija: las gotas caen siempre igual
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const drops: DropData[] = [];
  let tries = 0;
  while (drops.length < COUNT && tries < COUNT * 6) {
    tries++;
    const x = -0.98 + rand() * 1.96;
    const z = 1.3 + rand() * 0.75;
    const path: number[][] = [];
    for (let k = 0; k < SAMPLES; k++) {
      const hit = sample(x, z + k * DROP_STEP);
      if (!hit) break;
      path.push([hit[0], hit[1] + 0.004, hit[2]]);
    }
    if (path.length < 2) continue;
    drops.push({
      path,
      r: 0.007 + Math.pow(rand(), 2.2) * 0.02,
      delay: rand() * 0.6,
      speed: 0.7 + rand() * 0.8,
    });
  }
  return drops;
}

export class WaterOverlay {
  private ctx: CanvasRenderingContext2D;
  private drops: DropData[] = [];
  private w = 0;
  private h = 0;
  private dpr = 1;
  private dirty = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private reducedMotion: boolean,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }

  setDrops(drops: DropData[]) {
    this.drops = drops;
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  get size() {
    return { w: this.w, h: this.h };
  }

  clear() {
    if (!this.dirty) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.dirty = false;
  }

  draw(project: Projector, scale: ProjectionScale, progress: number) {
    this.clear();
    if (progress <= 0.02 || progress >= 0.999 || this.drops.length === 0) return;

    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.dirty = true;

    const form = this.reducedMotion ? 1 : clamp01((progress - 0.05) / 0.35);
    const roll = this.reducedMotion ? 0 : clamp01((progress - 0.55) / 0.45);

    for (const d of this.drops) {
      const grow = clamp01((form - d.delay * 0.6) / 0.4);
      if (grow <= 0) continue;

      // Rodar: acelera como bajo gravedad, cada gota a su ritmo, por su recorrido.
      const travel = roll * roll * d.speed * (SAMPLES - 1) * 1.1;
      const last = d.path.length - 1;
      if (travel > last + 1.5) continue;
      const i = Math.min(Math.floor(travel), last);
      const f = Math.min(1, travel - i);
      const a = d.path[i];
      const b = d.path[Math.min(i + 1, last)];
      const p = project(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
      if (!p) continue;
      // Al llegar al final del recorrido (borde del capot) se desvanece.
      const fade = travel > last ? 1 - clamp01((travel - last) / 1.5) : 1;
      const r = Math.max(1.2, ((d.r * scale) / Math.max(0.3, p.dist)) * (0.35 + 0.65 * smoothstep(grow)));
      const stretch = 1 + Math.min(0.7, roll * 1.6);
      this.bead(ctx, p.x, p.y, r, stretch, fade * smoothstep(grow));
    }
  }

  /** Una perla de agua: sombra abajo, cuerpo que hace de lente, brillo arriba. */
  private bead(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, stretch: number, alpha: number) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(1, stretch);

    const shadow = ctx.createRadialGradient(0, r * 0.35, r * 0.2, 0, r * 0.35, r * 1.25);
    shadow.addColorStop(0, "rgba(0,0,0,0.5)");
    shadow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, r * 0.35, r * 1.25, 0, Math.PI * 2);
    ctx.fill();

    const body = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.1, 0, 0, r);
    body.addColorStop(0, "rgba(255,255,255,0.06)");
    body.addColorStop(0.6, "rgba(10,0,2,0.3)");
    body.addColorStop(0.92, "rgba(255,200,208,0.28)");
    body.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = Math.max(0.5, r * 0.06);
    ctx.stroke();

    // Reflejo del tubo de luz del techo.
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.42, r * 0.26, r * 0.13, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function clamp01(t: number) {
  return Math.min(1, Math.max(0, t));
}
function smoothstep(t: number) {
  return t * t * (3 - 2 * t);
}
