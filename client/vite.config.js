import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";

// Navegadores antiguos (p. ej. el kiosco Sunmi con Android 7 y su Chrome
// de fábrica): el build por defecto de Vite solo arranca en Chrome 87+ y
// en esos equipos la página se quedaba en blanco (error de sintaxis con
// `??`, `type="module"`...). plugin-legacy genera además un bundle ES5
// con polyfills que se carga solo cuando el navegador no entiende el
// moderno; los navegadores actuales siguen recibiendo el bundle moderno.
export default defineConfig({
  plugins: [
    react(),
    legacy({
      targets: ["chrome >= 49", "android >= 5", "safari >= 10", "defaults"],
      modernPolyfills: true,
    }),
  ],
  build: {
    // Baja también el CSS (p. ej. `inset: 0` → top/right/bottom/left) para
    // que los modales y capas a pantalla completa se coloquen bien en
    // Chrome antiguos.
    cssTarget: "chrome61",
  },
  server: {
    port: 5173,
  },
});
