import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build works from any sub-path (e.g. GitHub Pages).
  base: "./",
  // Pre-bundle the lazily-imported AI modules so the dev server doesn't reload the page
  // the first time you click an AI button.
  optimizeDeps: {
    include: ["@magenta/music/esm/music_vae", "@magenta/music/esm/music_rnn"],
  },
  build: {
    // Main bundle is React + Tone.js (~170 KB gzipped). The AI models and TensorFlow
    // are split into their own lazy chunk that only loads when you use AI.
    chunkSizeWarningLimit: 1000,
  },
});
