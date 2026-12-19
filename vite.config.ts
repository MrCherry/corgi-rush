import { defineConfig } from "vite";
import { precompressGame } from "./scripts/precompress";
import { attachLobby } from "./server/index.mjs";

export default defineConfig({
  plugins: [
    precompressGame(),
    {
      name: "corgi-lobby",
      configureServer({ httpServer }) {
        if (httpServer) attachLobby(httpServer);
      },
      configurePreviewServer({ httpServer }) {
        attachLobby(httpServer);
      },
    },
  ],
  server: { host: "127.0.0.1" },
  build: {
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          physics: ["@dimforge/rapier3d-compat"],
        },
      },
    },
  },
});
