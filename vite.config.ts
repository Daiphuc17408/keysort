import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  build: {
    sourcemap: false,
    minify: "esbuild",
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
