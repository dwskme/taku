import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), svelte()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:4177",
    },
  },
  build: {
    target: "es2022",
    outDir: "dist",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("@codemirror") || id.includes("codemirror")) return "codemirror";
          if (id.includes("lucide-svelte")) return "icons";
          if (id.includes("bits-ui") || id.includes("paneforge")) return "ui-primitives";
          if (id.includes("@humanspeak/svelte-markdown")) return "markdown";
        },
      },
    },
  },
});
