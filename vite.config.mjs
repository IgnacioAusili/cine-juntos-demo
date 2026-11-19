import { defineConfig } from "vite";

export default defineConfig({
  // GitHub Pages publica el proyecto bajo una ruta que puede incluir el repo.
  base: "./",
  // Los recursos que Vite procesa viven en public/ por compatibilidad con
  // scripts/dev-server.js. El build los agrupa desde index.html y el paso
  // posterior conserva la carpeta para referencias dinámicas del runtime.
  publicDir: false,
  server: {
    headers: { "Cache-Control": "no-store" },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "assets",
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          groups: [
            {
              name: "app",
              test: (id) => /[\\/]src[\\/]/.test(id)
                && !/[\\/]src[\\/]main\.js(?:\?|$)/.test(id)
                && !/[\\/]src[\\/]features[\\/](?:chat|player)(?:[\\/]|$)/.test(id),
              maxSize: 768 * 1024,
            },
          ],
        },
      },
    },
  },
});
