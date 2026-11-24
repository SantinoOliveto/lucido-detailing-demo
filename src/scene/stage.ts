import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import { config } from "../config";
import { cameraGoal, fovFor } from "./camera-path";
import type { Look, Showroom } from "../showroom";
import type { ScrollProgress } from "./scroll-progress";
import { stills } from "./shots";
import { createFloor, createStudioEnvironment } from "./studio";
import { buildDrops, WaterOverlay, type DropData } from "./water";

type Options = {
  canvas: HTMLCanvasElement;
  waterCanvas: HTMLCanvasElement;
  stageEl: HTMLElement;
  progress: ScrollProgress;
  reducedMotion: boolean;
  onProgress: (ratio: number) => void;
  /** Modo captura (script de la secuencia): sin reflejo en piso a medias, buffer preservado. */
  capture?: boolean;
  showroom?: Showroom;
};

const DEFAULT_LOOK: Look = { color: config.colors[0].id, finish: "brillante" };

/** Parámetros de la laca por terminación. El clearcoat nunca baja a 0: cambiarlo de 0 a >0 recompila el shader. */
const FINISH = {
  brillante: { roughness: -1, clearcoat: 1, clearcoatRoughness: 0.03 },
  satinado: { roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.38 },
  mate: { roughness: 0.78, clearcoat: 0.08, clearcoatRoughness: 0.7 },
} as const;

/** La pintura "antes" de corregir: laca opaca y reflejos lavados por las micro rayas. */
const DAMAGED = { roughness: 0.62, clearcoat: 0.2, clearcoatRoughness: 0.68 };
const HAZE = new THREE.Color(0x8a8590);

/**
 * La pintura es el producto. El metalizado del modelo trae un mapa de normales
 * de "flake" de 128 px repetido que a esta distancia se lee como polvo: se
 * saca y se deja que el clearcoat haga de espejo con los tubos del estudio.
 * Los vidrios usan "transmission", que obliga a renderizar la escena dos veces
 * por frame: se cambian por vidrio transparente común, que a esta distancia se
 * ve igual.
 */
function tuneMaterial(material: THREE.Material | undefined) {
  const mat = material as THREE.MeshPhysicalMaterial | undefined;
  if (!mat || mat.userData.tuned) return;
  if (mat.transmission > 0) {
    mat.userData.tuned = true;
    mat.transmission = 0;
    mat.transparent = true;
    mat.opacity = 0.28;
    mat.roughness = 0.05;
    mat.envMapIntensity = 1.2;
    mat.needsUpdate = true;
    return;
  }
  if (!mat.name?.startsWith("Paint")) return;
  mat.userData.tuned = true;
  mat.normalMap = null;
  mat.envMapIntensity = 1.4;
  mat.clearcoat = Math.max(mat.clearcoat ?? 0, 1);
  mat.clearcoatRoughness = 0.03;
  mat.needsUpdate = true;
}

/**
 * Escena del auto en vivo: un renderer, un canvas fijo. En cada frame se pide
 * a ScrollProgress en qué plano estamos y la cámara se acerca con
 * amortiguación, así nunca salta aunque el scroll sí lo haga.
 */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  private car = new THREE.Group();
  private reflection: THREE.Group | null = null;
  private gltf: GLTF | null = null;
  private water: WaterOverlay;
  drops: DropData[] = [];

  private camPos = new THREE.Vector3();
  private camTarget = new THREE.Vector3();
  private goalPos = new THREE.Vector3();
  private goalTarget = new THREE.Vector3();
  private projected = new THREE.Vector3();
  private started = false;

  private visible = true;
  private appliedLook = "";
  private applyingLook = false;
  private clock = new THREE.Clock();
  private spin = 0;
  private isMobile = window.matchMedia("(max-width: 720px)").matches;

  constructor(private opts: Options) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: !this.isMobile,
      powerPreference: "high-performance",
      preserveDrawingBuffer: Boolean(opts.capture),
    });
    this.renderer.setPixelRatio(opts.capture ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene.background = new THREE.Color(0x050506);
    this.scene.environment = createStudioEnvironment(this.renderer);
    this.scene.fog = new THREE.Fog(0x050506, 9, 22);
    this.scene.add(createFloor());
    this.scene.add(this.car);

    // Luz de recorte desde atrás: separa la silueta del fondo negro.
    const rim = new THREE.DirectionalLight(0xffe4e8, 1.2);
    rim.position.set(-3, 4, -5);
    this.scene.add(rim);

    this.water = new WaterOverlay(opts.waterCanvas, opts.reducedMotion);
    this.resize();
    window.addEventListener("resize", this.onResize);
  }

  async load(): Promise<void> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this.gltf = await loader.loadAsync(config.modelUrl, (e) => {
      if (e.total) this.opts.onProgress(e.loaded / e.total);
    });

    const model = this.gltf.scene;
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) tuneMaterial((o as THREE.Mesh).material as THREE.Material);
    });
    this.car.add(model);

    // Reflejo en el piso: copia invertida bajo un piso semitransparente. Solo en desktop.
    if (!this.isMobile && !this.opts.reducedMotion) {
      this.reflection = this.car.clone(true);
      this.reflection.scale.y = -1;
      this.scene.add(this.reflection);
      const floor = this.scene.children.find((c) => c instanceof THREE.Group && c !== this.car && c !== this.reflection);
      const floorMesh = floor?.children[0] as THREE.Mesh | undefined;
      if (floorMesh) {
        const m = floorMesh.material as THREE.MeshStandardMaterial;
        m.transparent = true;
        m.opacity = 0.9;
      }
    }

    await this.selectVariant(config.variants.main);
    this.drops = buildDrops(this.createSurfaceSampler(model));
    this.water.setDrops(this.drops);
    this.renderer.compile(this.scene, this.camera);
  }

  /**
   * Rayos de arriba hacia abajo contra la chapa pintada del frente (capot y
   * guardabarros). Si el primer impacto no es pintura (rejilla, vidrio), ahí
   * no va una gota.
   */
  private createSurfaceSampler(model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    const painted = /^Body(Hood|PanelsColor|DoorLColor|DoorRColor)/;
    const targets: THREE.Object3D[] = [];
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) targets.push(o);
    });
    const ray = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const down = new THREE.Vector3(0, -1, 0);
    return (x: number, z: number) => {
      ray.set(origin.set(x, 3, z), down);
      const hit = ray.intersectObjects(targets, false)[0];
      if (!hit || !painted.test(hit.object.name) || /grill|Interior|Under/i.test(hit.object.name)) return null;
      return hit.point.toArray();
    };
  }

  /** Materiales de pintura en uso (cambian con la variante). */
  private paintMaterials(): THREE.MeshPhysicalMaterial[] {
    const out = new Set<THREE.MeshPhysicalMaterial>();
    this.car.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && m?.name?.startsWith("Paint")) out.add(m);
    });
    return [...out];
  }

  /** Color y terminación del showroom. Los colores con `tint` tiñen toda la pintura. */
  async applyLook(look: Look): Promise<void> {
    const key = `${look.color}|${look.finish}`;
    if (key === this.appliedLook || this.applyingLook) return;
    this.applyingLook = true;
    const color = config.colors.find((c) => c.id === look.color) ?? config.colors[0];
    await this.selectVariant(color.variant);
    const tint = (color as { tint?: string }).tint;
    const finish = FINISH[look.finish];
    for (const m of this.paintMaterials()) {
      if (m.userData.baseColor === undefined) {
        m.userData.baseColor = m.color.getHex();
        m.userData.baseRoughness = m.roughness;
      }
      m.color.setHex(tint ? Number.parseInt(tint.slice(1), 16) : m.userData.baseColor);
      m.roughness = finish.roughness < 0 ? m.userData.baseRoughness : finish.roughness;
      m.clearcoat = finish.clearcoat;
      m.clearcoatRoughness = finish.clearcoatRoughness;
    }
    this.appliedLook = key;
    this.applyingLook = false;
  }

  /** Pasa la pintura a "antes de corregir" (o la devuelve): laca opaca y un velo lechoso de micro rayas. */
  private setDamaged(on: boolean) {
    for (const m of this.paintMaterials()) {
      if (on) {
        m.userData.saved = [m.roughness, m.clearcoat, m.clearcoatRoughness];
        m.userData.savedColor = m.color.getHex();
        m.color.lerp(HAZE, 0.22);
        m.roughness = Math.max(m.roughness, DAMAGED.roughness);
        m.clearcoat = Math.min(m.clearcoat, DAMAGED.clearcoat);
        m.clearcoatRoughness = Math.max(m.clearcoatRoughness, DAMAGED.clearcoatRoughness);
      } else if (m.userData.saved) {
        [m.roughness, m.clearcoat, m.clearcoatRoughness] = m.userData.saved;
        m.color.setHex(m.userData.savedColor);
      }
    }
  }

  /** Cambia la pintura usando las variantes KHR_materials_variants del glb. */
  async selectVariant(name: string): Promise<void> {
    const gltf = this.gltf;
    if (!gltf) return;
    const ext = gltf.userData.gltfExtensions?.KHR_materials_variants as { variants: { name: string }[] } | undefined;
    if (!ext) return;
    const index = ext.variants.findIndex((v) => v.name === name);
    const jobs: Promise<void>[] = [];
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const def = mesh.isMesh ? mesh.userData.gltfExtensions?.KHR_materials_variants : undefined;
      if (!def) return;
      if (!mesh.userData.originalMaterial) mesh.userData.originalMaterial = mesh.material;
      const mapping = (def.mappings as { material: number; variants: number[] }[]).find((m) =>
        m.variants.includes(index),
      );
      if (!mapping) {
        mesh.material = mesh.userData.originalMaterial;
        return;
      }
      jobs.push(
        gltf.parser.getDependency("material", mapping.material).then((mat: THREE.Material) => {
          mesh.material = mat;
          gltf.parser.assignFinalMaterial(mesh);
          tuneMaterial(mesh.material as THREE.Material);
        }),
      );
    });
    await Promise.all(jobs);
  }

  private onResize = () => {
    this.isMobile = window.matchMedia("(max-width: 720px)").matches;
    this.resize();
  };

  private resize(w = window.innerWidth, h = window.innerHeight) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = fovFor(this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.water.resize(w, h, this.renderer.getPixelRatio());
  }

  /** Proyección de la cámara en vivo, para dibujar las gotas. */
  private project = (x: number, y: number, z: number) => {
    const p = this.projected.set(x, y, z);
    const dist = this.camera.position.distanceTo(p);
    p.project(this.camera);
    if (p.z > 1) return null;
    const { w, h } = this.water.size;
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, dist };
  };

  /** Un frame. Lo llama el ticker de GSAP (el mismo que mueve Lenis). */
  tick = (): void => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const s = this.opts.progress.get();
    if (s.visible !== this.visible) {
      this.visible = s.visible;
      this.opts.stageEl.style.opacity = s.visible ? "1" : "0";
      this.started = false; // al reaparecer, la cámara arranca en su plano sin viajar
    }
    if (!this.visible) {
      this.water.clear();
      return;
    }

    cameraGoal(s.from, s.to, s.k, this.camera.aspect, this.goalPos, this.goalTarget);
    if (!this.started) {
      this.camPos.copy(this.goalPos);
      this.camTarget.copy(this.goalTarget);
      this.started = true;
    }
    const ease = this.opts.reducedMotion ? 1 : 1 - Math.exp(-dt * 5.5);
    this.camPos.lerp(this.goalPos, ease);
    this.camTarget.lerp(this.goalTarget, ease);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    // Showroom: el giro y la pintura los elige el usuario. Fuera de él, todo vuelve al auto de siempre.
    const room = this.opts.showroom;
    if (room && s.showroom) room.update(dt);
    void this.applyLook(room && s.showroom ? room.look : DEFAULT_LOOK);

    // Giro lento de vitrina solo en el hero; se apaga al bajar para que los planos sean exactos.
    if (!this.opts.reducedMotion) this.spin += dt * 0.12 * s.hero;
    const angle = room && s.showroom ? room.yaw : Math.sin(this.spin) * 0.35 * s.hero;
    this.car.rotation.y = angle;
    if (this.reflection) this.reflection.rotation.y = angle;

    // El cierre "amanece": se encienden las luces del estudio.
    this.renderer.toneMappingExposure = 0.9 + s.lights * 0.55;

    this.renderer.render(this.scene, this.camera);
    // Comparación: la mitad izquierda se vuelve a dibujar con la pintura sin corregir.
    if (room && s.showroom && room.compare) {
      const { w, h } = this.water.size;
      this.renderer.setScissorTest(true);
      this.renderer.setScissor(0, 0, Math.round(w * room.split), h);
      this.setDamaged(true);
      this.renderer.render(this.scene, this.camera);
      this.setDamaged(false);
      this.renderer.setScissorTest(false);
    }
    const fovPx = this.water.size.h / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.water.draw(this.project, fovPx, s.water);
  };

  /* ---------------- Modo captura (scripts/render-sequence.mjs) ---------------- */

  /**
   * Renderiza un cuadro exacto del recorrido, sin amortiguación ni giro, y
   * devuelve la imagen y la matriz de proyección (para ubicar las gotas
   * encima de la imagen en el reproductor).
   */
  captureFrame(from: string, to: string, k: number, w: number, h: number, lights = 0) {
    if (this.renderer.domElement.width !== w || this.renderer.domElement.height !== h) this.resize(w, h);
    this.car.rotation.y = 0;
    if (this.reflection) this.reflection.rotation.y = 0;
    cameraGoal(from, to, k, w / h, this.camera.position, this.camTarget);
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();
    this.renderer.toneMappingExposure = 0.9 + lights * 0.55;
    this.renderer.render(this.scene, this.camera);
    const vp = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    return {
      image: this.renderer.domElement.toDataURL("image/webp", 0.8),
      vp: vp.elements.map((v) => Number(v.toFixed(6))),
      cam: this.camera.position.toArray().map((v) => Number(v.toFixed(4))),
      fov: this.camera.fov,
    };
  }

  /** Ids de los colores del showroom, para el script de la secuencia. */
  get colorIds(): string[] {
    return config.colors.map((c) => c.id);
  }

  /** Un cuadro del showroom: color, giro y estado (antes o después de corregir). */
  async captureShowroom(color: string, before: boolean, yaw: number, w: number, h: number) {
    if (this.renderer.domElement.width !== w || this.renderer.domElement.height !== h) this.resize(w, h);
    await this.applyLook({ color: color as Look["color"], finish: "brillante" });
    this.car.rotation.y = yaw;
    if (this.reflection) this.reflection.rotation.y = yaw;
    cameraGoal("showroom", "showroom", 0, w / h, this.camera.position, this.camTarget);
    this.camera.lookAt(this.camTarget);
    this.renderer.toneMappingExposure = 0.95;
    if (before) this.setDamaged(true);
    this.renderer.render(this.scene, this.camera);
    if (before) this.setDamaged(false);
    return this.renderer.domElement.toDataURL("image/webp", 0.8);
  }

  /** Renders de la galería con el mismo modelo, en sus tres pinturas. */
  async captureStills(w: number, h: number): Promise<string[]> {
    const out: string[] = [];
    this.resize(w, h);
    this.camera.fov = 30;
    this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = 1.15;
    this.car.rotation.y = 0;
    if (this.reflection) this.reflection.rotation.y = 0;
    for (const still of stills) {
      await this.selectVariant(config.variants[still.variant]);
      this.camera.position.copy(still.shot.position);
      this.camera.lookAt(still.shot.target);
      this.renderer.render(this.scene, this.camera);
      out.push(this.renderer.domElement.toDataURL("image/webp", 0.86));
    }
    await this.selectVariant(config.variants.main);
    return out;
  }
}
