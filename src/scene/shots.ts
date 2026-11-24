import { Vector3 } from "three";

/**
 * Planos de cámara. Cada sección con `data-shot="<nombre>"` en el HTML lleva la
 * cámara a su plano mientras se scrollea. Coordenadas del modelo: el frente
 * mira a +z, el lado izquierdo del auto a +x, el piso es y = 0.
 */
export type Shot = { position: Vector3; target: Vector3 };

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const shots: Record<string, Shot> = {
  hero: { position: v(4.4, 1.45, 5.5), target: v(0, 0.5, 0.25) },
  paint: { position: v(2.2, 1.4, 3.9), target: v(0, 0.62, 1.45) },
  ceramic: { position: v(1.55, 1.32, 3.35), target: v(0.3, 0.68, 1.75) },
  wheels: { position: v(2.45, 0.52, 2.6), target: v(0.95, 0.4, 1.46) },
  ppf: { position: v(1.1, 0.78, 5.2), target: v(0, 0.55, 1.5) },
  interior: { position: v(0.42, 0.98, -0.35), target: v(-0.08, 0.6, 1.0) },
  // Showroom: el auto centrado, un poco alto para dejar lugar a los controles de abajo.
  showroom: { position: v(4.5, 1.3, 5.2), target: v(0, 0.38, 0.15) },
  // Apuntado bajo: el auto queda en la mitad de arriba y el texto del cierre sobre piso oscuro.
  closing: { position: v(-6.1, 2.0, 6.5), target: v(0, -0.3, 0.1) },
};

/** Planos para los renders de la galería, en el orden de los slots del HTML. */
export const stills: { shot: Shot; variant: "main" | "pearl" | "graphite" }[] = [
  { shot: { position: v(4.6, 1.2, 5.1), target: v(0, 0.48, 0.2) }, variant: "main" },
  { shot: { position: v(6.4, 0.85, 0.3), target: v(0, 0.5, 0.25) }, variant: "pearl" },
  { shot: { position: v(-3.8, 1.5, -4.9), target: v(0, 0.5, -0.2) }, variant: "graphite" },
  { shot: { position: v(2.4, 0.46, 2.15), target: v(0.95, 0.38, 1.46) }, variant: "main" },
];
