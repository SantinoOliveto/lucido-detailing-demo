import { config } from "./config";

export type ColorId = (typeof config.colors)[number]["id"];
export type FinishId = (typeof config.finishes)[number]["id"];
export type Look = { color: ColorId; finish: FinishId };

/** Rango de giro del showroom (radianes). La secuencia pre-renderizada cubre exactamente este rango. */
export const YAW_MIN = -0.9;
export const YAW_MAX = 0.9;

/**
 * El showroom: el usuario elige color y terminación, gira el auto arrastrando
 * y compara la pintura antes y después de corregirla con una línea. Solo
 * guarda el estado y maneja la interfaz; quien dibuja (3D en vivo o
 * secuencia) lo lee en cada frame.
 */
export class Showroom {
  look: Look = { color: config.colors[0].id, finish: "brillante" };
  compare = false;
  /** Posición de la línea de comparación, 0 a 1 del ancho de pantalla. */
  split = 0.5;
  yaw = 0.35;

  private userYaw = 0.35;
  private lastInput = -Infinity;
  private drag: { mode: "yaw" | "split"; x: number; yaw: number } | null = null;
  private time = 0;

  constructor(
    private root: HTMLElement,
    private reducedMotion: boolean,
  ) {
    this.buildColors();
    this.bindFinishes();
    this.bindCompare();
    this.bindDrag();
    this.bindKeyboard();
    this.updateCta();
  }

  /** En la secuencia pre-renderizada no hay terminaciones: se esconde el control. */
  setFinishAvailable(available: boolean) {
    const group = this.root.querySelector<HTMLElement>("[data-finishes]");
    if (group) group.hidden = !available;
    if (!available) this.look = { ...this.look, finish: "brillante" };
  }

  /** Balanceo suave cuando nadie lo toca, como un auto en una vitrina. */
  update(dt: number) {
    this.time += dt;
    const idle = performance.now() - this.lastInput > 2500;
    const target = idle && !this.reducedMotion ? 0.55 * Math.sin(this.time * 0.35) + 0.1 : this.userYaw;
    this.yaw += (target - this.yaw) * (1 - Math.exp(-dt * (idle ? 1.5 : 12)));
    this.yaw = Math.min(YAW_MAX, Math.max(YAW_MIN, this.yaw));
  }

  private touch() {
    this.lastInput = performance.now();
  }

  private buildColors() {
    const box = this.root.querySelector<HTMLElement>("[data-colors]")!;
    for (const c of config.colors) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip chip--color";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(c.id === this.look.color));
      b.dataset.color = c.id;
      b.innerHTML = `<span class="chip__swatch" style="--swatch:${c.swatch}"></span><span>${c.name}</span>`;
      b.addEventListener("click", () => {
        this.look = { ...this.look, color: c.id };
        box.querySelectorAll("[data-color]").forEach((el) => el.setAttribute("aria-checked", String(el === b)));
        this.touch();
        this.updateCta();
      });
      box.append(b);
    }
  }

  private bindFinishes() {
    const buttons = this.root.querySelectorAll<HTMLButtonElement>("[data-finish]");
    buttons.forEach((b) =>
      b.addEventListener("click", () => {
        this.look = { ...this.look, finish: b.dataset.finish as FinishId };
        buttons.forEach((el) => el.setAttribute("aria-checked", String(el === b)));
        this.updateCta();
      }),
    );
  }

  private bindCompare() {
    const toggle = this.root.querySelector<HTMLButtonElement>("[data-compare-toggle]")!;
    const overlay = this.root.querySelector<HTMLElement>("[data-split]")!;
    const range = this.root.querySelector<HTMLInputElement>("[data-split-range]")!;
    toggle.addEventListener("click", () => {
      this.compare = !this.compare;
      toggle.setAttribute("aria-pressed", String(this.compare));
      overlay.hidden = !this.compare;
      range.disabled = !this.compare;
      this.root.classList.toggle("is-comparing", this.compare);
    });
    range.addEventListener("input", () => this.setSplit(Number(range.value) / 100));
  }

  private setSplit(v: number) {
    this.split = Math.min(0.95, Math.max(0.05, v));
    this.root.style.setProperty("--split", `${this.split * 100}%`);
    const range = this.root.querySelector<HTMLInputElement>("[data-split-range]")!;
    range.value = String(Math.round(this.split * 100));
  }

  /** Arrastrar gira el auto; con la comparación prendida, arrastrar cerca de la línea la mueve. */
  private bindDrag() {
    const area = this.root.querySelector<HTMLElement>("[data-showroom-stage]")!;
    area.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button, a, input, label")) return;
      const nearLine = this.compare && Math.abs(e.clientX - this.split * window.innerWidth) < 48;
      this.drag = { mode: nearLine ? "split" : "yaw", x: e.clientX, yaw: this.userYaw };
      area.setPointerCapture(e.pointerId);
      area.classList.add("is-dragging");
      this.touch();
    });
    area.addEventListener("pointermove", (e) => {
      if (!this.drag) return;
      this.touch();
      if (this.drag.mode === "split") this.setSplit(e.clientX / window.innerWidth);
      else this.userYaw = Math.min(YAW_MAX, Math.max(YAW_MIN, this.drag.yaw + (e.clientX - this.drag.x) * 0.006));
    });
    const end = () => {
      this.drag = null;
      area.classList.remove("is-dragging");
    };
    area.addEventListener("pointerup", end);
    area.addEventListener("pointercancel", end);
  }

  private bindKeyboard() {
    const range = this.root.querySelector<HTMLInputElement>("[data-yaw-range]")!;
    range.addEventListener("input", () => {
      this.userYaw = YAW_MIN + (Number(range.value) / 100) * (YAW_MAX - YAW_MIN);
      this.touch();
    });
  }

  private updateCta() {
    const color = config.colors.find((c) => c.id === this.look.color)!;
    const finish = config.finishes.find((f) => f.id === this.look.finish)!;
    const text = config.showroomMessage.replace("{color}", color.name.toLowerCase()).replace("{finish}", finish.name.toLowerCase());
    const cta = this.root.querySelector<HTMLAnchorElement>("[data-showroom-cta]");
    if (cta) cta.href = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(text)}`;
  }
}
