import { defineConfig } from "vite";

// Túneles para mostrar la demo desde afuera (ngrok). El punto inicial habilita cualquier subdominio.
const allowedHosts = [".ngrok-free.dev", ".ngrok-free.app", ".ngrok.app"];

export default defineConfig({
  server: { allowedHosts },
  preview: { allowedHosts },
  build: {
    // El chunk grande es three.js y se carga con import() después del primer pintado.
    chunkSizeWarningLimit: 800,
  },
});
