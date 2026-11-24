import type { Vector3 } from "three";

import { shots } from "./shots";

/**
 * Posición y objetivo de cámara para un tramo (from → to, avance k) y una
 * proporción de pantalla. Es la misma cuenta para el 3D en vivo y para
 * renderizar los cuadros de la secuencia.
 */
export function cameraGoal(from: string, to: string, k: number, aspect: number, pos: Vector3, target: Vector3) {
  const A = shots[from];
  const B = shots[to];
  pos.lerpVectors(A.position, B.position, k);
  target.lerpVectors(A.target, B.target, k);

  // En pantallas angostas la cámara se aleja del objetivo para que entre el auto.
  // Adentro de la cabina no: alejarse sacaría la cámara por la luneta.
  const inside = from === "interior" || to === "interior";
  const portrait = aspect < 0.8;
  const pull = inside ? 1 : portrait ? 1.75 : aspect < 1.2 ? 1.18 : 1;
  if (pull !== 1) pos.sub(target).multiplyScalar(pull).add(target);

  // En vertical el texto va abajo: se apunta más bajo para que el auto suba en el cuadro.
  // El cierre ya viene apuntado bajo desde su plano.
  if (portrait && !inside && from !== "closing" && to !== "closing") target.y -= 0.32;
}

/** Lente según la proporción: en vertical el auto no entra con el mismo FOV. */
export function fovFor(aspect: number): number {
  return aspect < 0.8 ? 46 : aspect < 1.2 ? 38 : 32;
}
