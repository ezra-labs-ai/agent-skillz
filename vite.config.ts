import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: "index.html",
        voice: "voice/index.html",
        privacy: "privacy/index.html",
        terms: "terms/index.html",
      },
    },
  },
});
