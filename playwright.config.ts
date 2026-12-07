import { defineConfig } from "@playwright/test";

const port = 8789;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: [{
    command: `node tests/helpers/start-web.mjs ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  }, {
    command: "node tests/helpers/start-web.mjs 8790 --mock-vendors",
    url: "http://127.0.0.1:8790",
    reuseExistingServer: false,
    timeout: 60_000,
  }, {
    command: "node tests/helpers/start-web.mjs 8791 --mock-challenge",
    url: "http://127.0.0.1:8791",
    reuseExistingServer: false,
    timeout: 60_000,
  }, {
    command: "node tests/helpers/start-web.mjs 8792 --mock-payments",
    url: "http://127.0.0.1:8792",
    reuseExistingServer: false,
    timeout: 60_000,
  }, {
    command: "node tests/helpers/start-web.mjs 8793 --mock-waffo",
    url: "http://127.0.0.1:8793",
    reuseExistingServer: false,
    timeout: 60_000,
  }],
});
