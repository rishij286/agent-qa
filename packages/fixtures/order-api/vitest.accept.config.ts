import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.accept.test.ts"],
    environment: "node",
  },
});
