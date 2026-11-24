/**
 * Lo que cambia de un cliente a otro, fuera del HTML y del CSS.
 * Textos: index.html. Colores y tipografías: variables al principio de src/styles.css.
 */
export const config = {
  /** Número de WhatsApp en formato internacional, sin "+" ni espacios. Ficticio en la demo. */
  whatsapp: "5491100000000",
  /** Mensaje con el que se abre el chat. {plan} se reemplaza si el botón es de un paquete. */
  whatsappMessage: "Hola, quiero reservar un turno en Lúcido.",
  whatsappPlanMessage: "Hola, quiero reservar el paquete {plan} en Lúcido.",

  /** Modelo 3D (glb). Ver README para cambiarlo y recomprimirlo. */
  modelUrl: "/models/car.glb",
  /** Mensaje del botón del showroom. {color} y {finish} se reemplazan con la elección. */
  showroomMessage: "Hola, quiero dejar mi auto así: {color}, terminación {finish}. ¿Qué me recomiendan?",

  /**
   * Colores del showroom. `variant` es una pintura que trae el glb; `tint`
   * tiñe la pintura principal sobre esa variante (sirve para sumar colores
   * que el modelo no trae). Si cambiás esta lista, corré `npm run sequence`.
   */
  colors: [
    { id: "candy", name: "Rojo candy", variant: "Carmine Candy", swatch: "#b3122a" },
    { id: "pearl", name: "Perla", variant: "Pearly Swirly", swatch: "#d8d5ce" },
    { id: "graphite", name: "Grafito", variant: "Torched Graphite", swatch: "#3b3c41" },
    { id: "navy", name: "Azul noche", variant: "Carmine Candy", tint: "#0b1a46", swatch: "#16295f" },
  ],
  finishes: [
    { id: "brillante", name: "Brillante" },
    { id: "satinado", name: "Satinado" },
    { id: "mate", name: "Mate" },
  ],

  /** Variante de pintura que trae el glb para cada uso. */
  variants: {
    main: "Carmine Candy",
    pearl: "Pearly Swirly",
    graphite: "Torched Graphite",
  },
} as const;
