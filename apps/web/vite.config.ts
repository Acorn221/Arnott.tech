import react from "@vitejs/plugin-react";
import * as path from "path";
import { defineConfig } from "vite";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  envDir: path.resolve(import.meta.dirname, "../.."),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    host: true,
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        changeOrigin: true,
        ws: true, // Enable WebSocket proxying
      },
    },
  },
  define: {
    _global: {},
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "react", priority: 2, test: /node_modules[\\/](react|react-dom|react-router|scheduler|use-sync-external-store|@babel[\\/]runtime)[\\/]/ },
            { name: "redux", priority: 1, test: /node_modules[\\/](@reduxjs[\\/]toolkit|react-redux)[\\/]/ },
            { name: "three", test: /node_modules[\\/](three|@react-three[\\/]fiber)[\\/]/ },
          ],
        },
      },
    },
  },
});
