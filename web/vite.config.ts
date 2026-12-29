import solidPlugin from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), solidPlugin()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:4177",
    },
  },
  build: {
    target: "es2022",
    outDir: "dist",
  },
});
