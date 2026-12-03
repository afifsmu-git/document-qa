import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const host = "127.0.0.1";
const api = `http://${host}:3100`;
const stub = `http://${host}:11435`;
const frontend = `http://${host}:4174`;
// Playwright reloads this config in workers. Keep the database chosen by the runner.
const database = process.env.E2E_DB_NAME ?? `project_qa_e2e_${randomUUID().replaceAll("-", "")}`;
const mongoUri = process.env.E2E_MONGODB_URI ?? "mongodb://127.0.0.1:27017/?replicaSet=rs0";
const databaseEnv = { MONGODB_URI: mongoUri, MONGODB_DATABASE: database };

process.env.E2E_DB_NAME = database;
process.env.E2E_MONGODB_URI = mongoUri;
process.env.E2E_STUB_URL = stub;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/setup.ts",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ["junit", { outputFile: "test-results/junit.xml" }],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  use: { baseURL: frontend, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{
    name: "chromium",
    use: {
      ...devices["Desktop Chrome"],
      channel: process.env.E2E_BROWSER_CHANNEL || undefined,
    },
  }],
  webServer: [
    {
      command: "node e2e/ollama-stub.mjs",
      url: `${stub}/health`,
      env: { E2E_STUB_PORT: "11435" },
    },
    {
      command: "node apps/server/dist/main.js",
      url: `${api}/api/health`,
      env: { ...databaseEnv, PORT: "3100", HOST: host, OLLAMA_URL: stub, OLLAMA_MODEL: "qwen2.5:1.5b" },
    },
    {
      command: "node apps/server/dist/worker.js",
      wait: { stdout: /Ingestion worker ready/ },
      env: databaseEnv,
    },
    {
      command: "npm run preview -w @project-qa/web -- --host 127.0.0.1 --port 4174 --strictPort",
      url: frontend,
      env: { API_PROXY_TARGET: api },
    },
  ],
});
