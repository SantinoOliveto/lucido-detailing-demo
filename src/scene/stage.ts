import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import { config } from "../config";
import { cameraGoal, fovFor } from "./camera-path";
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
};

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

    // Giro lento de vitrina solo en el hero; se apaga al bajar para que los planos sean exactos.
    if (!this.opts.reducedMotion) this.spin += dt * 0.12 * s.hero;
    const angle = Math.sin(this.spin) * 0.35 * s.hero;
    this.car.rotation.y = angle;
    if (this.reflection) this.reflection.rotation.y = angle;

    // El cierre "amanece": se encienden las luces del estudio.
    this.renderer.toneMappingExposure = 0.9 + s.lights * 0.55;

    this.renderer.render(this.scene, this.camera);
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
