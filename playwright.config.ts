import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 30000,
  use: {
    baseURL: "http://127.0.0.1:48123",
    channel: "chrome",
    trace: "off", video: "off", screenshot: "off",
  },
  webServer: {
    command: "node tests/serve.mjs",
    url: "http://127.0.0.1:48123",
  },
});
