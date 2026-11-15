import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const backendPort = process.env.VITE_BACKEND_PORT || "8090";
const frontendPort = Number(process.env.VITE_PORT || 5173);

const proxyConfig = {
  "/api": {
    target: `http://127.0.0.1:${backendPort}`,
    changeOrigin: true,
  },
  "/ws/hive": {
    target: `ws://127.0.0.1:${backendPort}`,
    ws: true,
  },
  "/ws/incubator": {
    target: `ws://127.0.0.1:${backendPort}`,
    ws: true,
  },
  "/sandbox": {
    target: `http://127.0.0.1:${backendPort}`,
    changeOrigin: true,
  },
  "/studio": {
    target: `http://127.0.0.1:${backendPort}`,
    changeOrigin: true,
  },
  "/assets": {
    target: `http://127.0.0.1:${backendPort}`,
    changeOrigin: true,
  },
};

const noCacheHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

export default defineConfig({
  plugins: [react()],
  cacheDir: ".vite-playground",
  resolve: {
    dedupe: ["react", "react-dom"],
    preserveSymlinks: true,
  },
  server: {
    port: frontendPort,
    proxy: proxyConfig,
    headers: noCacheHeaders,
  },
  preview: {
    port: frontendPort,
    proxy: proxyConfig,
    headers: noCacheHeaders,
  },
});
