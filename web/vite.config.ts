import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
export default defineConfig({
  root,
  esbuild: { jsx: "automatic" },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    fs: {
      strict: true,
      allow: [root, fileURLToPath(new URL("../node_modules", import.meta.url))],
    },
    proxy: { "/api": "http://127.0.0.1:3001" },
  },
});
