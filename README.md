# Document Q&A frontend

Run npm install and npm run dev from the workspace root. Open the URL printed by Vite. Run npm run build to type-check and build the frontend.

This frontend adapts the composer, Markdown renderer, icons, and stylesheet from [hbtabi/ai-chat-ui](https://github.com/hbtabi/ai-chat-ui) at commit ea31b09ee3eb8eaeb156911e180c47309093d1db. See [the upstream MIT license](apps/web/LICENSE).

## NestJS integration

Vite proxies /api to http://127.0.0.1:3000. In production the HTTPS reverse proxy should serve the static build and forward /api to NestJS. The API handles uploads, scoped Q&A, and conversation history. The worker extracts and indexes queued uploads.

| Endpoint | Request and response |
|---|---|
| GET /api/documents | Array of document summaries |
| POST /api/documents | Multipart file field named file. Returns 202 after recording the upload. |
| DELETE /api/documents/:id | Deletes or schedules deletion of one document. Accepts a 204 response. |
| GET /api/conversations | Array of conversation summaries |
| GET /api/conversations/:id | Conversation with its ordered turns |
| POST /api/ask | JSON with question, documentId, and conversationId. Null documentId searches all ready documents. Null conversationId starts a chat. Returns the updated conversation. |

See [the frontend API client](apps/web/src/api/client.ts) for response types. Return a MODEL_UNAVAILABLE error code for Ollama downtime and an insufficient_evidence turn for unsupported questions.

## Local API development

Local MongoDB must run as a replica set so the worker can publish chunks and a ready status atomically, and deletion can remove a document and its chunks together. For local MongoDB Community, create a data directory and start a single-node replica set.

```sh
mkdir mongo-data
mongod --dbpath mongo-data --bind_ip 127.0.0.1 --port 27017 --replSet rs0
```

Initialize the set once from another terminal. Wait for it to become primary before starting the API.

```sh
mongosh "mongodb://127.0.0.1:27017/?directConnection=true" --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
```

Install [Ollama](https://ollama.com/download) locally and make sure its server is running. Pull the model with `ollama pull qwen2.5:1.5b`. The expected endpoint is http://127.0.0.1:11434. Set OLLAMA_URL and OLLAMA_MODEL in the server environment to override the defaults.

From the workspace root, run npm install and npm run build. Then start these in separate terminals.

```sh
npm run dev:api
npm run dev:worker
npm run dev
```

The API and worker use [the server environment template](apps/server/.env.example). Copy it to apps/server/.env to override defaults. Check GET http://127.0.0.1:3000/api/health before uploading.

The worker extracts selectable text from PDFs and reads UTF-8 TXT files. It supports PDFs up to 200 pages and extracts up to 1,000,000 characters per document within the 5 MiB upload limit. Unreadable, scanned, and password-protected PDFs receive a processing error. An interrupted job becomes eligible for another attempt when its two-minute lease expires.

Questions are independent and each can target a different document. Ollama selects numbered source sentences from the retrieved passages. The API verifies the selected IDs and renders the original sentences with citations. Questions with several supported facts can return multiple excerpts. Each request sends a limited set of relevant sentences to Ollama. Use Cancel to stop a pending answer and keep the question in the composer for retry. The app keeps up to 100 turns per conversation and 1,000 characters per question. Saved citations resolve their excerpts from the current document library. A deleted source remains listed by name in the conversation and displays as unavailable.

### Sample documents and expected answers

| Fixture | Question | Expected evidence |
|---|---|---|
| [workshop.pdf](e2e/fixtures/workshop.pdf) | When does the Alder Workshop open on Saturdays? | 9:30 a.m., page 1 |
| [reading-room.txt](e2e/fixtures/reading-room.txt) | How long can I borrow a book from the Maple Reading Room? | 14 days, in the first passage |
| Both | What is the workshop's admission price? | Insufficient evidence |

## Browser verification

With the local MongoDB replica set running, build the workspace and run the Playwright suite from the root.

```sh
npm run build
npx playwright install chromium
npm run test:e2e
```

The suite starts the compiled frontend, NestJS API, ingestion worker, and a deterministic Ollama stub on loopback. It uses a unique MongoDB database and drops it at the end of the run. Set E2E_MONGODB_URI to use a different local replica set. Set E2E_BROWSER_CHANNEL to msedge to use an installed Microsoft Edge browser. Reports are written to playwright-report and test-results.

The [CircleCI configuration](.circleci/config.yml) runs the same suite with its own MongoDB replica-set container and uploads HTML reports, JUnit results, and failure traces. It uses the locked Playwright package version and a matching browser image. To activate it, publish the repository to GitHub and authorize it in CircleCI. The job requires no production secrets. [CircleCI project setup](https://circleci.com/docs/guides/getting-started/create-project/)

### Real-model verification

Run the [sample questions](#sample-documents-and-expected-answers) separately with qwen2.5:1.5b. The local smoke test found the workshop opening time on page 1 and the 14-day loan period in the TXT passage. It returned insufficient evidence for the admission-price question. One local run displayed the cited PDF answer in about 1.7 seconds after the file was ready. Model and hardware performance can differ from this local measurement.

## AWS demo

The live demo uses qwen3:4b-instruct-2507-q4_K_M. The tracked [AWS service configuration](deploy/aws/) includes the systemd units, Nginx templates, and environment template.
