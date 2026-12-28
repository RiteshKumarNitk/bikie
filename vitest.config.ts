import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // apps/web's `@/…` path alias (tsconfig "paths"), so route tests can import real lib helpers
  // instead of having to mock every one. Only `@/` is matched: `@bikie/*` packages are untouched.
  resolve: {
    alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./apps/web/", import.meta.url)) }],
  },
  test: {
    include: [
      "packages/**/src/**/*.test.ts",
      "packages/**/src/**/*.spec.ts",
      "apps/web/app/api/**/*.test.ts",
      "apps/web/lib/**/*.test.ts",
    ],
    environment: "node",
    globals: false,
  },
});
