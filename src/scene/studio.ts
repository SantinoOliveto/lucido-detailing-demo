import * as THREE from "three";

/**
 * Ambiente de estudio hecho por código, sin HDR: un box negro con tubos de luz
 * en el techo y paneles a los costados. Es lo que se refleja en la pintura, así
 * que las líneas de luz sobre el auto son las mismas que usa un detailer para
 * inspeccionar el barniz.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020203);

  const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 6.2) });
  const soft = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.4, 1.5) });
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.45) });

  // Tubos del techo, a lo largo del auto.
  const tubeGeo = new THREE.BoxGeometry(0.12, 0.05, 7);
  for (const x of [-1.6, -0.55, 0.55, 1.6]) {
    const m = new THREE.Mesh(tubeGeo, tube);
    m.position.set(x, 4.2, 0);
    scene.add(m);
  }
  // Tubo transversal, da el reflejo cruzado sobre el capot.
  const cross = new THREE.Mesh(new THREE.BoxGeometry(5, 0.05, 0.12), tube);
  cross.position.set(0, 4.1, 2.6);
  scene.add(cross);

  // Paneles laterales suaves, para que los costados no queden negros.
  const panelGeo = new THREE.PlaneGeometry(6, 1.4);
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(panelGeo, soft);
    p.position.set(side * 5, 1.6, 0);
    p.rotation.y = -side * Math.PI * 0.5;
    scene.add(p);
  }
  // Un rebote rojo bajo, atrás: el acento de la marca en los reflejos.
  const rim = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.5), warm);
  rim.position.set(0, 0.6, -6);
  scene.add(rim);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  tubeGeo.dispose();
  panelGeo.dispose();
  return env;
}

/** Piso del estudio: reflectivo sutil y una sombra de contacto pintada a mano. */
export function createFloor(): THREE.Group {
  const group = new THREE.Group();

  // El piso se funde en negro hacia los bordes: nunca se ve dónde termina.
  const fadeSize = 256;
  const fc = document.createElement("canvas");
  fc.width = fc.height = fadeSize;
  const fg = fc.getContext("2d")!;
  const fade = fg.createRadialGradient(fadeSize / 2, fadeSize / 2, 0, fadeSize / 2, fadeSize / 2, fadeSize / 2);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(0.35, "#bbb");
  fade.addColorStop(1, "#000");
  fg.fillStyle = fade;
  fg.fillRect(0, 0, fadeSize, fadeSize);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(9, 64),
    new THREE.MeshStandardMaterial({
      color: 0x030304,
      roughness: 0.42,
      metalness: 0.0,
      envMapIntensity: 0.22,
      alphaMap: new THREE.CanvasTexture(fc),
      transparent: true,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  // Sombra de contacto: gradiente radial estirado al largo del auto.
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(0,0,0,0.95)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.6)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 5.6),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.002, 0.24);
  group.add(shadow);

  return group;
}
