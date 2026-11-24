/**
 * Traduce el scroll a "en qué plano estamos". No depende de three.js: la usan
 * el 3D en vivo y el reproductor de cuadros pre-renderizados, así los dos
 * modos se mueven exactamente igual.
 *
 * Cada sección con `data-shot="<nombre>"` es un ancla. Entre dos anclas el
 * plano se sostiene un rato y recién después viaja al siguiente.
 */
export type ScrollState = {
  from: string;
  to: string;
  /** Avance crudo entre las dos anclas, 0 a 1. */
  t: number;
  /** Avance del viaje de cámara ya suavizado, 0 a 1. */
  k: number;
  /** Peso del hero (para el giro de vitrina). */
  hero: number;
  /** Progreso del test de agua del cerámico. */
  water: number;
  /** Encendido de luces del cierre. */
  lights: number;
  /** Si la escena tiene que verse (se oculta entre servicios y cierre, salvo en el showroom). */
  visible: boolean;
  /** Estamos en el showroom: el auto lo controla el usuario, no el scroll. */
  showroom: boolean;
};

type Anchor = { name: string; top: number };

export const SHOT_ORDER = ["hero", "paint", "ceramic", "wheels", "ppf", "interior", "showroom", "closing"] as const;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Cuánto del tramo la cámara se queda quieta antes de viajar al plano siguiente. */
export function holdFor(to: string): number {
  if (to === "closing") return 0.82;
  // Del cerámico a las llantas: la cámara espera a que el agua termine de rodar.
  if (to === "wheels") return WATER_SPAN;
  return 0.38;
}

/** Parte del tramo del cerámico que ocupa el test de agua. */
export const WATER_SPAN = 0.8;

/** Suavizado del viaje entre dos planos, compartido con el render de cuadros. */
export function travel(t: number, to: string, reducedMotion: boolean): number {
  const hold = holdFor(to);
  return reducedMotion ? (t > 0.5 ? 1 : 0) : smooth(clamp01((t - hold) / (1 - hold)));
}

export class ScrollProgress {
  private anchors: Anchor[] = [];
  private hideFrom = Infinity;
  private showFrom = Infinity;
  private closingTop = Infinity;
  private showroomFrom = Infinity;
  private showroomTo = -Infinity;

  constructor(private reducedMotion: boolean) {
    this.measure();
  }

  /** Recalcula dónde empieza cada sección. Llamar si cambia el layout. */
  measure = (): void => {
    const y = window.scrollY;
    this.anchors = Array.from(document.querySelectorAll<HTMLElement>("[data-shot]"))
      .filter((el) => (SHOT_ORDER as readonly string[]).includes(el.dataset.shot!))
      .map((el) => ({ name: el.dataset.shot!, top: el.getBoundingClientRect().top + y }));

    const vh = window.innerHeight;
    const services = document.querySelector<HTMLElement>(".services");
    const closing = document.querySelector<HTMLElement>(".closing");
    if (services) this.hideFrom = services.getBoundingClientRect().bottom + y - vh * 0.55;
    if (closing) {
      this.closingTop = closing.getBoundingClientRect().top + y;
      this.showFrom = this.closingTop - vh * 0.7;
    }
    const showroom = document.querySelector<HTMLElement>('[data-shot="showroom"]');
    if (showroom) {
      const r = showroom.getBoundingClientRect();
      this.showroomFrom = r.top + y - vh * 0.6;
      this.showroomTo = r.bottom + y - vh * 0.4;
    }
  };

  get(y = window.scrollY): ScrollState {
    const a = this.anchors;
    // El showroom manda sobre el scroll: plano fijo, el auto lo mueve el usuario.
    if (y >= this.showroomFrom && y <= this.showroomTo) {
      return { from: "showroom", to: "showroom", t: 0, k: 0, hero: 0, water: 0, lights: 0, visible: true, showroom: true };
    }
    const visible = y < this.hideFrom || y > this.showFrom;
    if (a.length === 0) {
      return { from: "hero", to: "hero", t: 0, k: 0, hero: 1, water: 0, lights: 0, visible, showroom: false };
    }
    let i = 0;
    while (i < a.length - 1 && y >= a[i + 1].top) i++;
    const from = a[i];
    const to = a[Math.min(i + 1, a.length - 1)];
    const t = clamp01((y - from.top) / Math.max(1, to.top - from.top));
    const k = travel(t, to.name, this.reducedMotion);
    const vh = window.innerHeight;
    return {
      from: from.name,
      to: to.name,
      t,
      k,
      hero: from.name === "hero" ? 1 - k : 0,
      water: from.name === "ceramic" ? clamp01(t / WATER_SPAN) : 0,
      lights:
        to.name === "closing" || from.name === "closing"
          ? clamp01((y - (this.closingTop - vh * 0.4)) / (vh * 0.9))
          : 0,
      visible,
      showroom: false,
    };
  }
}
