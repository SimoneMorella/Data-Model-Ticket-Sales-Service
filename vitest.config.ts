import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests share one real database, so run files one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
