import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    {
      name: "stub-server-only",
      resolveId(id) {
        if (id === "server-only") return "\0server-only";
      },
      load(id) {
        if (id === "\0server-only") return "export {};";
      },
    },
    tsconfigPaths(),
    react(),
  ],
  test: {
    include: [
      "features/**/*.test.{ts,tsx}",
      "lib/**/*.test.{ts,tsx}",
      "app/**/*.test.{ts,tsx}",
      "components/**/*.test.{ts,tsx}",
    ],
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    css: true,
    passWithNoTests: false,
  },
});
