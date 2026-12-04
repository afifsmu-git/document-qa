import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";

const pdf = "workshop.pdf";
const txt = "reading-room.txt";
const workshopQuestion = "When does the Alder Workshop open on Saturdays?";
const readingQuestion = "How long can I borrow a book from the Maple Reading Room?";
const insufficient = /There isn.t enough evidence/;

function fixture(name: string) {
  return resolve("e2e", "fixtures", name);
}

async function setBehavior(page: Page, behavior: "normal" | "unavailable" | "invalid-citation" | "delayed") {
  const response = await page.request.post(`${process.env.E2E_STUB_URL}/behavior`, { data: { behavior } });
  expect(response.ok()).toBeTruthy();
}

async function upload(page: Page, name: string) {
  await page.locator('input[type="file"]').setInputFiles(fixture(name));
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row.getByText("ready", { exact: true })).toBeVisible();
}

async function ask(page: Page, value: string) {
  const question = page.getByRole("textbox", { name: "Question" });
  await question.fill(value);
  await question.press("Enter");
}

test.beforeEach(async ({ page }) => {
  const uri = process.env.E2E_MONGODB_URI;
  const name = process.env.E2E_DB_NAME;
  if (!uri || !name || !/^project_qa_e2e_[0-9a-f]{32}$/.test(name)) {
    throw new Error("An isolated test database was not configured.");
  }
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const db = client.db(name);
    for (const collection of ["documents", "chunks", "conversations"]) {
      await db.collection(collection).deleteMany({});
    }
  } finally {
    await client.close();
  }
  await setBehavior(page, "normal");
});

test("uploads a PDF, shows a cited answer, restores history, and handles a deleted source", async ({ page }) => {
  await page.goto("/");
  await upload(page, pdf);
  await ask(page, workshopQuestion);

  const turn = page.getByLabel("Question and answer");
  await expect(turn.locator(".markdown").getByText("9:30 a.m.")).toBeVisible();
  const citation = turn.locator("summary").filter({ hasText: /workshop\.pdf . Page 1/ });
  await citation.click();
  await expect(turn.locator("blockquote")).toContainText("The Alder Workshop opens at 9:30 a.m. on Saturdays.");
  await expect(page).toHaveURL(/\?chat=[a-f0-9]{24}$/);

  await page.reload();
  await expect(citation).toBeVisible();
  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(citation).toHaveCount(0);
  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("button", { name: workshopQuestion }).click();
  await expect(citation).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete workshop.pdf" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: pdf })).toHaveCount(0);
  await citation.click();
  await expect(turn.getByText("Source passage unavailable.")).toBeVisible();
  await page.reload();
  await citation.click();
  await expect(turn.getByText("Source passage unavailable.")).toBeVisible();
});

test("limits answers to the selected ready document", async ({ page }) => {
  await page.goto("/");
  await upload(page, pdf);
  await upload(page, txt);

  await page.getByLabel("Search in").selectOption({ label: txt });
  await ask(page, workshopQuestion);
  await expect(page.getByText(insufficient)).toBeVisible();

  await ask(page, readingQuestion);
  const turn = page.getByLabel("Question and answer").last();
  await expect(turn.locator(".markdown").getByText("14 days")).toBeVisible();
  await expect(turn.locator("summary")).toContainText("reading-room.txt");
  await expect(turn.locator("summary")).not.toContainText("workshop.pdf");
});

test("shows insufficient evidence for an unsupported fact and rejects invalid citations", async ({ page }) => {
  await page.goto("/");
  await upload(page, pdf);
  await ask(page, "What is the workshop's admission price?");
  await expect(page.getByText(insufficient)).toHaveCount(1);

  await setBehavior(page, "invalid-citation");
  await ask(page, workshopQuestion);
  await expect(page.getByText(insufficient)).toHaveCount(2);
  await expect(page.locator("summary")).toHaveCount(0);
});

test("keeps the question retryable when Ollama is unavailable", async ({ page }) => {
  await page.goto("/");
  await upload(page, pdf);
  await setBehavior(page, "unavailable");
  await ask(page, workshopQuestion);
  await expect(page.getByRole("alert")).toContainText("Ollama is unavailable");
  await expect(page.getByRole("textbox", { name: "Question" })).toHaveValue(workshopQuestion);
  await expect(page.getByLabel("Question and answer")).toHaveCount(0);

  await setBehavior(page, "normal");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByLabel("Question and answer")).toHaveCount(1);
  await expect(page.locator(".markdown").getByText("9:30 a.m.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("rejects unsupported files and reports an unreadable PDF", async ({ page }) => {
  await page.goto("/");
  const picker = page.locator('input[type="file"]');
  await picker.setInputFiles({ name: "unsupported.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") });
  await expect(page.getByRole("alert")).toContainText("Choose one nonempty PDF or TXT file");
  await expect(page.getByRole("listitem")).toHaveCount(0);

  await picker.setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\ninvalid") });
  const row = page.getByRole("listitem").filter({ hasText: "broken.pdf" });
  await expect(row.getByText("failed", { exact: true })).toBeVisible();
  await expect(row.getByText(/PDF could not be read/)).toBeVisible();
});

test("supports the document drawer and keyboard submission on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 850 });
  await page.goto("/");
  const drawer = page.getByRole("button", { name: "Documents" });
  await drawer.click();
  await upload(page, txt);
  await drawer.click();

  await ask(page, readingQuestion);
  await expect(page.locator(".markdown").getByText("14 days")).toBeVisible();
  await expect(page.locator("summary")).toContainText("reading-room.txt");
});

test("returns both requested facts when the evidence spans separate documents", async ({ page }) => {
  await page.goto("/");
  await upload(page, pdf);
  const sunday = "workshop-sunday.txt";
  await page.locator('input[type="file"]').setInputFiles({
    name: sunday,
    mimeType: "text/plain",
    buffer: Buffer.from("Alder Workshop opens at 11 a.m. on Sundays."),
  });
  await expect(page.getByRole("listitem").filter({ hasText: sunday }).getByText("ready", { exact: true })).toBeVisible();

  await ask(page, "What are both weekend opening times for Alder Workshop?");
  const turn = page.getByLabel("Question and answer");
  await expect(turn.locator(".markdown").getByText("9:30 a.m.")).toBeVisible();
  await expect(turn.locator(".markdown").getByText("11 a.m.")).toBeVisible();
  await expect(turn.locator("summary")).toHaveCount(2);
  await expect(turn.locator("summary").filter({ hasText: pdf })).toBeVisible();
  await expect(turn.locator("summary").filter({ hasText: sunday })).toBeVisible();
});

test("cancels a slow question and immediately frees the model for another request", async ({ page }) => {
  await page.goto("/");
  await upload(page, pdf);
  await setBehavior(page, "delayed");
  await ask(page, workshopQuestion);

  const pending = async () => {
    const response = await page.request.get(`${process.env.E2E_STUB_URL}/health`);
    return (await response.json()).delayedRequests;
  };
  await expect.poll(pending).toBe(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect.poll(pending).toBe(0);
  await expect(page.getByRole("textbox", { name: "Question" })).toHaveValue(workshopQuestion);
  await expect(page.getByLabel("Question and answer")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  await setBehavior(page, "normal");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.locator(".markdown").getByText("9:30 a.m.")).toBeVisible();
  await expect(page.getByLabel("Question and answer")).toHaveCount(1);
});
