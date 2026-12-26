import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const sdk = (f: string) => fileURLToPath(new URL(`./.games-service/packages/sdk/src/${f}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@game-table\/sdk\/cards$/, replacement: sdk("cards.ts") },
      { find: /^@game-table\/sdk$/, replacement: sdk("index.ts") },
      { find: /^\/shared\//, replacement: fileURLToPath(new URL("./.games-service/apps/table-host/public/shared/", import.meta.url)) },
    ],
  },
  server: { fs: { allow: ["."] } },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
