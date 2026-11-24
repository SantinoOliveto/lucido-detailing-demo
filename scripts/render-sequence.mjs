// Genera la secuencia pre-renderizada (para celulares y equipos sin GPU) y los
// renders de la galería, con la misma escena 3D de la página.
//
// Uso: npm run sequence
// Necesita Google Chrome instalado (usa playwright-core con channel "chrome",
// no descarga navegadores). Levanta su propio servidor de Vite.
//
// Salida:
//   public/sequence/{desktop,mobile}/<n>.webp  cuadros del recorrido
//   public/sequence/manifest.json              tramos, cámaras y gotas
//   public/renders/<n>.webp                    galería
import fs from "node:fs/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const FRAMES_PER_SEGMENT = 30;
const SEGMENTS = [
  ["hero", "paint"],
  ["paint", "ceramic"],
  ["ceramic", "wheels"],
  ["wheels", "ppf"],
  ["ppf", "interior"],
];
// Horizontal para pantallas anchas, vertical para celulares.
const SETS = { desktop: [1600, 900], mobile: [720, 1280] };
// Showroom: ángulos por color y estado (mismo rango que YAW_MIN/YAW_MAX de src/showroom.ts).
const ROOM_FRAMES = 20;
const YAW_MIN = -0.9;
const YAW_MAX = 0.9;

const server = await createServer({ logLevel: "error", server: { port: 5199, strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];

// Headless con la GPU real (Direct3D en Windows); sin estos flags Chrome usa render por software.
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on("pageerror", (e) => console.error("página:", e));
await page.goto(`${url}?capture`);
await page.waitForFunction(() => window.__capture, null, { timeout: 120000 });
console.log("Escena cargada. Renderizando…");

const save = (path, dataUrl) => fs.writeFile(path, Buffer.from(dataUrl.split(",")[1], "base64"));
const manifest = { sets: {}, segments: [], closing: 0, drops: [] };

for (const [name, [w, h]] of Object.entries(SETS)) {
  const dir = `public/sequence/${name}`;
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const frames = [];
  let fov = 32;
  let index = 0;
  const segments = [];
  for (const [from, to] of SEGMENTS) {
    segments.push({ from, to, start: index, count: FRAMES_PER_SEGMENT });
    for (let f = 0; f < FRAMES_PER_SEGMENT; f++) {
      const k = f / (FRAMES_PER_SEGMENT - 1);
      const r = await page.evaluate(([a, b, k, w, h]) => window.__capture.captureFrame(a, b, k, w, h, 0), [from, to, k, w, h]);
      await save(`${dir}/${index}.webp`, r.image);
      frames.push({ vp: r.vp, cam: r.cam });
      fov = r.fov;
      index++;
    }
  }
  const closing = await page.evaluate(([w, h]) => window.__capture.captureFrame("closing", "closing", 0, w, h, 0), [w, h]);
  await save(`${dir}/${index}.webp`, closing.image);
  frames.push({ vp: closing.vp, cam: closing.cam });
  manifest.sets[name] = { width: w, height: h, fov, frames };

  // Showroom: cada color en sus dos estados (corregida y sin corregir), en ROOM_FRAMES ángulos.
  await fs.mkdir(`${dir}/showroom`, { recursive: true });
  const colors = await page.evaluate(() => window.__capture.colorIds);
  for (const color of colors) {
    for (const state of ["after", "before"]) {
      for (let f = 0; f < ROOM_FRAMES; f++) {
        const yaw = YAW_MIN + ((YAW_MAX - YAW_MIN) * f) / (ROOM_FRAMES - 1);
        const img = await page.evaluate(
          ([c, b, y, w, h]) => window.__capture.captureShowroom(c, b, y, w, h),
          [color, state === "before", yaw, w, h],
        );
        await save(`${dir}/showroom/${color}-${state}-${f}.webp`, img);
      }
    }
  }
  manifest.showroom = { frames: ROOM_FRAMES, yawMin: YAW_MIN, yawMax: YAW_MAX, colors };
  console.log(`  ${name}: showroom ${colors.length} colores`);
  manifest.segments = segments;
  manifest.closing = index;
  console.log(`  ${name}: ${frames.length} cuadros`);
}

const drops = await page.evaluate(() => window.__capture.drops);
manifest.drops = drops.map((d) => ({
  ...d,
  path: d.path.map((p) => p.map((v) => Number(v.toFixed(4)))),
}));
await fs.writeFile("public/sequence/manifest.json", JSON.stringify(manifest));

await fs.mkdir("public/renders", { recursive: true });
await page.evaluate(() => window.__capture.applyLook({ color: "candy", finish: "brillante" }));
const stills = await page.evaluate(() => window.__capture.captureStills(1280, 800));
await Promise.all(stills.map((s, i) => save(`public/renders/${i}.webp`, s)));
console.log(`  galería: ${stills.length} renders`);

await browser.close();
await server.close();
console.log("Listo.");
