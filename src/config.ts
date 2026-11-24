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
  /** Variante de pintura que trae el glb para cada uso. */
  variants: {
    main: "Carmine Candy",
    pearl: "Pearly Swirly",
    graphite: "Torched Graphite",
  },
} as const;
