/**
 * Antes/después de una corrección, dibujado por código (sin fotos con derechos).
 * Es un capot rojo candy visto de cerca con el reflejo de un tubo de luz. El
 * "antes" lleva velo y hologramas de lavado: los arcos finos que aparecen
 * alrededor de cada fuente de luz cuando la pintura tiene micro rayas.
 */
export function initCompare(root: HTMLElement): void {
  const before = root.querySelector<HTMLCanvasElement>("[data-compare-before]")!;
  const after = root.querySelector<HTMLCanvasElement>("[data-compare-after]")!;
  const range = root.querySelector<HTMLInputElement>("[data-compare-range]")!;

  const setSplit = (value: number) => root.style.setProperty("--split", `${value}%`);
  range.addEventListener("input", () => setSplit(Number(range.value)));
  setSplit(Number(range.value));

  let drawnFor = "";
  const draw = () => {
    const rect = root.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    const key = `${w}x${h}`;
    if (key === drawnFor || w === 0) return;
    drawnFor = key;
    paint(before, w, h, true);
    paint(after, w, h, false);
  };

  // Se dibuja recién cuando la sección se acerca: no compite con la carga del auto.
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        draw();
        io.disconnect();
        window.addEventListener("resize", debounce(draw, 200));
      }
    },
    { rootMargin: "600px 0px" },
  );
  io.observe(root);
}

function paint(canvas: HTMLCanvasElement, w: number, h: number, damaged: boolean) {
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;

  // Pintura: rojo candy profundo con caída de luz hacia los bordes.
  const base = g.createLinearGradient(0, 0, w * 0.3, h);
  base.addColorStop(0, "#2a0309");
  base.addColorStop(0.45, "#7d0b1d");
  base.addColorStop(0.7, "#4a0611");
  base.addColorStop(1, "#140205");
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);

  // Profundidad del candy: un brillo interno bajo la laca.
  const glow = g.createRadialGradient(w * 0.62, h * 0.55, 0, w * 0.62, h * 0.55, Math.max(w, h) * 0.6);
  glow.addColorStop(0, "rgba(255,60,80,0.35)");
  glow.addColorStop(1, "rgba(255,60,80,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);

  // Reflejo del tubo de luz: una banda diagonal. Con pintura sana tiene bordes nítidos.
  const cx = w * 0.58;
  const cy = h * 0.44;
  const angle = -0.32;
  const len = Math.hypot(w, h) * 1.2;
  const thick = Math.max(w, h) * 0.022;
  g.save();
  g.translate(cx, cy);
  g.rotate(angle);
  g.filter = damaged ? `blur(${thick * 0.55}px)` : `blur(${thick * 0.06}px)`;
  g.fillStyle = damaged ? "rgba(255,235,238,0.55)" : "rgba(255,248,250,0.96)";
  g.fillRect(-len / 2, -thick / 2, len, thick);
  // Segundo tubo, más lejos y más tenue.
  g.fillStyle = damaged ? "rgba(255,230,234,0.22)" : "rgba(255,240,243,0.42)";
  g.fillRect(-len / 2, thick * 3.2, len, thick * 0.55);
  g.restore();
  g.filter = "none";

  if (damaged) {
    // Velo: la luz se dispersa en las micro rayas y lava el color.
    g.fillStyle = "rgba(255,220,225,0.09)";
    g.fillRect(0, 0, w, h);

    // Hologramas: arcos concéntricos alrededor del punto más brillante del reflejo.
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const unit = Math.max(w, h);
    g.lineCap = "round";
    for (let i = 0; i < 520; i++) {
      const r = unit * (0.02 + rand() * 0.55);
      const start = rand() * Math.PI * 2;
      const sweep = 0.05 + rand() * 0.35;
      const near = 1 - Math.min(1, r / (unit * 0.55));
      g.strokeStyle = `rgba(255,236,240,${0.05 + near * 0.22 * rand()})`;
      g.lineWidth = Math.max(0.6, unit * 0.0011);
      g.beginPath();
      g.arc(cx, cy, r, start, start + sweep);
      g.stroke();
    }
    // Rayas sueltas de lavado.
    for (let i = 0; i < 60; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const l = unit * (0.03 + rand() * 0.12);
      const a = rand() * Math.PI;
      g.strokeStyle = `rgba(255,240,242,${0.06 + rand() * 0.12})`;
      g.lineWidth = Math.max(0.5, unit * 0.0008);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  } else {
    // Laca corregida: un segundo reflejo nítido, como un espejo.
    const spec = g.createLinearGradient(0, 0, w, h);
    spec.addColorStop(0, "rgba(255,255,255,0.08)");
    spec.addColorStop(0.5, "rgba(255,255,255,0)");
    g.fillStyle = spec;
    g.fillRect(0, 0, w, h);
  }

  // Viñeta para que el panel tenga volumen.
  const vig = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);
}

function debounce(fn: () => void, ms: number) {
  let t = 0;
  return () => {
    clearTimeout(t);
    t = window.setTimeout(fn, ms);
  };
}
