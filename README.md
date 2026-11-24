<div align="center">

<img src="public/renders/0.webp" alt="Render del auto en rojo candy, tres cuartos de frente" width="100%" />

# Lúcido · estudio de detailing

**Landing premium con un auto en 3D que la cámara recorre mientras scrolleás.**
Pintura, cerámico, llantas, PPF e interior, cada uno en su plano, con el test de agua del cerámico como momento estrella.

![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-r187-000000?logo=threedotjs&logoColor=white)
![GSAP](https://img.shields.io/badge/GSAP-3.15-88CE02?logo=greensock&logoColor=black)
![Lenis](https://img.shields.io/badge/Lenis-1.3-111111)

</div>

> Demo. La marca, la dirección, los precios, las lecturas y los testimonios son ficticios.

---

## Qué tiene

- **Auto 3D en un estudio de pulido:** reflejos de tubos de luz armados por código (sin HDR), piso reflectivo y sombra de contacto.
- **Cámara guiada por scroll:** cada servicio ocupa la pantalla y la cámara viaja al detalle que corresponde, con amortiguación para que nunca salte.
- **Test de agua del cerámico:** gotas que se forman como perlas sobre la pintura real del modelo y ruedan hacia la trompa.
- **Modo híbrido:**
  - 3D en vivo en desktop con placa de video.
  - Secuencia pre-renderizada (la técnica de las páginas de Apple) en celulares y equipos sin aceleración. Se ve igual y no le exige nada al dispositivo.
- **Showroom:** elegís color (rojo candy, perla, grafito o azul noche) y terminación (brillante, satinada o mate), girás el auto arrastrando y comparás con una línea la pintura sin corregir contra la corregida. El botón de reserva manda la elección por WhatsApp.
- **Antes/después arrastrable:** hologramas de lavado contra laca espejo, dibujado por código.
- **Paquetes, proceso, testimonios y preguntas frecuentes**, con reserva directa por WhatsApp.
- **Accesible y liviana:** HTML semántico, teclado, contraste AA, `prefers-reduced-motion` y unos 54 KB de JS inicial. El 3D carga después del primer pintado.

## Arrancar

```bash
npm install
npm run dev        # http://localhost:5173
```

Necesita **Node 20 o más nuevo**.

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Chequea tipos y genera `dist/` |
| `npm run preview` | Sirve el build (http://localhost:4173) |
| `npm run model` | Limpia y comprime el modelo 3D (ver abajo) |
| `npm run sequence` | Renderiza la secuencia para celulares y la galería |

## Personalizar

| Qué | Dónde |
|---|---|
| Textos, servicios, precios, preguntas y dirección | `index.html` |
| Colores, tipografías, radios y espaciados | variables al principio de `src/styles.css` |
| Número y mensajes de WhatsApp | `src/config.ts` |
| Colores y terminaciones del showroom | `src/config.ts` (`colors`, `finishes`) y correr `npm run sequence` |
| Planos de cámara de cada sección | `src/scene/shots.ts` |
| Luces y reflejos del estudio | `src/scene/studio.ts` |

Cada sección con `data-shot="nombre"` en el HTML lleva la cámara al plano de ese nombre en `shots.ts`. El acento (`--accent`) va de la mano con la pintura del auto (`config.variants.main`): si cambiás uno, cambiá el otro.

## Cómo funciona

```
scroll ──▶ scroll-progress.ts ──▶ "plano y avance"
                                     │
          ┌──────────────────────────┴──────────────────────────┐
          ▼                                                     ▼
   3D en vivo (stage.ts)                      Secuencia (sequence/player.ts)
   three.js + cámara amortiguada              canvas 2D + cuadros WebP
   desktop con GPU                            celulares y equipos sin GPU
          └───────────────┬─────────────────────────────────────┘
                          ▼
              Gotas del cerámico (water.ts)
              proyectadas sobre la pintura en los dos modos
```

- **`scroll-progress.ts`** traduce el scroll a "en qué plano estoy y cuánto avancé". Lo comparten los dos modos, por eso se mueven exactamente igual.
- **`camera-path.ts`** calcula la cámara para cada plano y proporción de pantalla. En vertical se aleja y sube el auto en el cuadro.
- **La página elige el modo sola:** si el navegador dibuja WebGL por software (aceleración apagada) o es un celular, va la secuencia. Si no hay nada, queda un fondo de estudio con la marca.

## Modelo 3D

El modelo publicado es `public/models/car.glb` (2,4 MB, comprimido con meshopt y texturas WebP). Para regenerarlo desde el original:

```bash
mkdir -p assets-src
curl -L -o assets-src/CarConcept.glb https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb
npm run model
```

`npm run model` le saca los logos de Khronos y lo comprime. No usa `--join` ni `--palette` porque renombran los materiales y rompen las variantes de pintura.

Para usar otro auto: tiene que tener una licencia que lo permita (CC0, o CC-BY con crédito). Después hay que revisar los planos en `shots.ts`, con el frente hacia +z, y la expresión de mallas pintadas en `createSurfaceSampler` (`src/scene/stage.ts`).

## Secuencia pre-renderizada

```bash
npm run sequence
```

Levanta Vite, abre Chrome headless **con tu GPU** (playwright-core, sin descargar navegadores; necesita Google Chrome instalado) y escribe:

- `public/sequence/desktop/` (1600×900) y `public/sequence/mobile/` (720×1280): 151 cuadros WebP cada uno.
- `public/sequence/manifest.json`: tramos, cámara por cuadro y recorridos de las gotas.
- `public/sequence/*/showroom/`: 20 ángulos por color, corregida y sin corregir (en el celular no hay terminaciones: solo colores).
- `public/renders/`: renders fijos (el de la portada de este README).

> Cada vez que cambies planos, luces o el modelo, volvé a correr `npm run sequence` y commiteá el resultado. El servidor de deploy no puede generarla.

## Deploy

Sitio estático: funciona en **Vercel** o **Netlify** sin configuración extra.

- **Build:** `npm run build`
- **Output:** `dist`
- **Node:** 20 o más nuevo

Para mostrarlo desde tu máquina con **ngrok**:

```bash
npm run build && npm run preview
ngrok http 4173
```

Los dominios de ngrok ya están habilitados en `vite.config.ts`.

## Estructura

```
├─ index.html              contenido de toda la página
├─ public/
│  ├─ models/car.glb       modelo optimizado
│  ├─ sequence/            cuadros pre-renderizados + manifest
│  ├─ renders/             galería
│  └─ people/              retratos de ejemplo
├─ scripts/
│  ├─ prepare-model.mjs    limpia el modelo original
│  └─ render-sequence.mjs  genera secuencia y galería
└─ src/
   ├─ main.ts              arranque, scroll suave, animaciones, WhatsApp, modo de escena
   ├─ config.ts            WhatsApp, modelo, variantes
   ├─ styles.css           tokens + estilos
   ├─ showroom.ts          showroom: color, terminación, giro y comparación
   ├─ fx/compare.ts        antes/después
   ├─ scene/               3D en vivo, cámara, estudio, gotas
   └─ sequence/player.ts   reproductor de la secuencia
```

## Créditos

- **Modelo 3D** "CarConcept" © 2024 Darmstadt Graphics Group GmbH, modelo y texturas de Eric Chadwick, bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fuente: [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept). Modificado: sin logos de Khronos, texturas de cubiertas y patente reemplazadas por colores lisos, comprimido.
- **Retratos de testimonios** (`public/people/`): fotos de ejemplo de randomuser.me. Reemplazar por fotos reales con permiso del cliente.
- **Tipografías** Geist y Geist Mono (SIL Open Font License), vía Fontsource.
- **Librerías:** three.js (MIT), GSAP (licencia estándar de GreenSock, gratuita), Lenis (MIT).
