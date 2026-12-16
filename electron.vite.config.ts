import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  main: {
    build: {
      rollupOptions: { input: { index: "src/main/index.ts", aiConnector: "src/main/ai/connector.ts" } },
    },
  },
  preload: {},
  renderer: {
    plugins: [react()],
  },
});
