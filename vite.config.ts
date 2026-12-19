import { defineConfig } from "vite";
import { precompressGame } from "./scripts/precompress.ts";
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
    target: ["chrome107", "edge107", "firefox104", "safari16"],
    reportCompressedSize: false,
    chunkSizeWarningLimit: 2500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "three", test: /[\\/]node_modules[\\/]three[\\/]/ },
            {
              name: "physics",
              test: /[\\/]@dimforge[\\/]rapier3d-compat[\\/]/,
            },
          ],
        },
      },
    },
  },
});
