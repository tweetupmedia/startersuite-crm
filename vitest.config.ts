import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: {
    "@": path.resolve(import.meta.dirname, "src"),
    // Next.js guard for server modules; a no-op here so tests can call the data layer.
    "server-only": path.resolve(import.meta.dirname, "tests/server-only.ts"),
  } },
  test: { environment: "node", include: ["tests/**/*.test.ts"], fileParallelism: false },
});
