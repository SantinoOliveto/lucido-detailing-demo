import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles.css";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

import { config } from "./config";
import { initCompare } from "./fx/compare";
import { ScrollProgress } from "./scene/scroll-progress";
import { Showroom } from "./showroom";
import type { Manifest } from "./sequence/player";

gsap.registerPlugin(ScrollTrigger);

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string) => Array.from(document.querySelectorAll<T>(sel));

/* ---------- WhatsApp: todos los botones de reservar ---------- */
for (const a of $$<HTMLAnchorElement>("[data-wa]")) {
  const plan = a.dataset.waPlan;
  const text = plan ? config.whatsappPlanMessage.replace("{plan}", plan) : config.whatsappMessage;
  a.href = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(text)}`;
  a.target = "_blank";
  a.rel = "noopener";
}

/* ---------- Paquetes: el punto lleno/hueco también se dice en voz ---------- */
for (const li of $$("[data-in], [data-out]")) {
  const sr = document.createElement("span");
  sr.className = "visually-hidden";
  sr.textContent = li.hasAttribute("data-in") ? "Incluye: " : "No incluye: ";
  li.prepend(sr);
}

/* ---------- Antes / después ---------- */
const compare = $("[data-compare]");
if (compare) initCompare(compare);

/* ---------- Scroll suave ---------- */
let lenis: Lenis | null = null;
if (!reducedMotion) {
  lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis!.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

// Links internos: con Lenis el salto también es suave y respeta la nav fija.
for (const a of $$<HTMLAnchorElement>('a[href^="#"]:not([data-wa])')) {
  a.addEventListener("click", (e) => {
    const id = a.getAttribute("href")!;
    const target = id === "#top" ? document.body : $(id);
    if (!target) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(target as HTMLElement, { offset: id === "#top" ? 0 : -60, duration: 1.4 });
    else target.scrollIntoView();
    if (id !== "#top") (target as HTMLElement).setAttribute("tabindex", "-1");
    (target as HTMLElement).focus({ preventScroll: true });
  });
}

/* ---------- Entradas de texto: una sola gramática para toda la página ---------- */
function revealHero() {
  const lines = $$(".hero__title > span");
  if (reducedMotion) return;
  for (const line of lines) {
    const mask = document.createElement("span");
    mask.className = "line-mask";
    line.replaceWith(mask);
    mask.append(line);
  }
  gsap.from(lines, { yPercent: 110, duration: 1.3, ease: "expo.out", stagger: 0.09 });
  gsap.from(".hero__aside > *", { y: 18, autoAlpha: 0, duration: 1.1, ease: "expo.out", delay: 0.35, stagger: 0.08 });
}

if (!reducedMotion) {
  // Títulos de sección y bloques: suben y se aclaran una vez, al entrar.
  const blocks = $$(
    ".section-head, .readings__title, .reading, .plan, .step, .quote, .faq__aside, .faq__list, .closing__copy, .compare__frame",
  );
  gsap.set(blocks, { autoAlpha: 0, y: 36 });
  ScrollTrigger.batch(blocks, {
    start: "top 88%",
    once: true,
    onEnter: (batch) =>
      gsap.to(batch, { autoAlpha: 1, y: 0, duration: 1.1, ease: "expo.out", stagger: 0.08, overwrite: true }),
  });

  // Paneles de servicio: el texto entra con un barrido de brillo, como la luz sobre la laca.
  for (const panel of $$(".service__panel")) {
    const parts = panel.querySelectorAll(":scope > *");
    gsap.fromTo(
      parts,
      { autoAlpha: 0, y: 40, filter: "blur(8px)" },
      {
        autoAlpha: 1,
        y: 0,
        filter: "blur(0px)",
        ease: "expo.out",
        stagger: 0.06,
        scrollTrigger: { trigger: panel.parentElement, start: "top 70%", end: "top 15%", scrub: 0.6 },
      },
    );
    gsap.to(parts, {
      autoAlpha: 0,
      y: -30,
      ease: "power2.in",
      stagger: 0.03,
      scrollTrigger: { trigger: panel.parentElement, start: "bottom 95%", end: "bottom 55%", scrub: 0.6 },
    });
  }

  // Lecturas: el "después" cuenta desde el "antes".
  for (const el of $$("[data-count]")) {
    const end = Number(el.dataset.count);
    const start = Number((el.previousElementSibling?.previousElementSibling?.textContent ?? "0").replace(/\D/g, ""));
    const suffix = el.dataset.suffix ?? "";
    const counter = { v: start };
    ScrollTrigger.create({
      trigger: el,
      start: "top 85%",
      once: true,
      onEnter: () =>
        gsap.to(counter, {
          v: end,
          duration: 1.6,
          ease: "expo.out",
          onUpdate: () => (el.textContent = `${Math.round(counter.v)}${suffix}`),
        }),
    });
  }
}

/* ---------- Escena: 3D en vivo, secuencia pre-renderizada o fondo estático ---------- */
const stageEl = $("[data-stage]")!;
const loader = $("[data-loader]")!;
const fill = $("[data-loader-fill]")!;
const progress = new ScrollProgress(reducedMotion);
const capture = new URLSearchParams(location.search).has("capture");
const showroomEl = $("[data-showroom]");
const showroom = showroomEl ? new Showroom(showroomEl, reducedMotion) : undefined;
let loaderClosed = false;

function closeLoader() {
  if (loaderClosed) return;
  loaderClosed = true;
  loader.classList.add("is-done");
  revealHero();
}
// Si la red está lenta, la página no espera al auto más de unos segundos.
if (!capture) setTimeout(closeLoader, 6000);

// El layout cambia (fuentes, FAQ abiertas, resize): se vuelven a medir las secciones.
new ResizeObserver(() => {
  progress.measure();
  ScrollTrigger.refresh();
}).observe(document.body);

/**
 * El 3D en vivo solo donde hay GPU de verdad y pantalla grande. Sin WebGL, con
 * WebGL dibujado por software (aceleración apagada, sin placa de video) o en
 * celulares, va la secuencia pre-renderizada: se ve igual y no exige nada.
 */
function canRunRealtime() {
  if (capture) return true;
  if (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 900) return false;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

const sceneOptions = () => ({
  canvas: $("[data-gl]")! as HTMLCanvasElement,
  waterCanvas: $("[data-water]")! as HTMLCanvasElement,
  stageEl,
  progress,
  reducedMotion,
  showroom,
  onProgress: (r: number) => (fill.style.transform = `scaleX(${Math.max(0.04, r)})`),
});

async function bootRealtime() {
  const { Stage } = await import("./scene/stage");
  const stage = new Stage({ ...sceneOptions(), capture });
  await stage.load();
  if (capture) {
    (window as unknown as { __capture: typeof stage }).__capture = stage;
    return;
  }
  gsap.ticker.add(stage.tick);
}

async function bootSequence() {
  const res = await fetch("/sequence/manifest.json");
  if (!res.ok) throw new Error("No hay secuencia: corré npm run sequence");
  const manifest = (await res.json()) as Manifest;
  const { SequencePlayer } = await import("./sequence/player");
  // Las terminaciones necesitan el 3D en vivo: en la secuencia solo hay colores.
  showroom?.setFinishAvailable(false);
  const player = new SequencePlayer(manifest, sceneOptions());
  gsap.ticker.add(player.tick);
  // El primer cuadro ya alcanza para mostrar la página.
  await new Promise((r) => setTimeout(r, 400));
}

async function bootScene() {
  try {
    if (canRunRealtime()) await bootRealtime();
    else await bootSequence();
  } catch (err) {
    console.error("No se pudo cargar la escena", err);
    stageEl.classList.add("is-fallback");
    showroomEl?.classList.add("is-unavailable");
  }
  fill.style.transform = "scaleX(1)";
  setTimeout(closeLoader, 250);
}

if (document.readyState === "complete") void bootScene();
else window.addEventListener("load", () => void bootScene(), { once: true });
