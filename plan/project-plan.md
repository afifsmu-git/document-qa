# Module implementation plan

## Delivery sequence

1. Set up the workspace, then finish a local PDF-to-answer flow through the API and UI.
2. Add history, deletion, and recovery states. Verify the full workflow with the real local model.
3. Automate browser checks in CircleCI before deploying and recording the AWS demo.

## 1. Workspace and local runtime

**Goal** — Give a reviewer a reproducible way to run the app.

| Task | Brief solution |
|---|---|
| Set up the workspace | Create npm workspaces for the React client and NestJS server. Pin a supported Node version and commit the lockfile. |
| Configure local services | Document how to start MongoDB and Ollama and pull the selected model. Provide an environment template for the database URL, Ollama URL, and model tag. |
| Connect the frontend and API | Route browser requests through a development proxy and use the same API paths behind the deployment proxy. |
| Add safe diagnostics | Add a health endpoint and basic logging for ingestion failures and model errors. Keep secrets and uploaded text out of logs. |

**Done when** a fresh checkout starts using documented commands and the UI can reach the API. This module unlocks the rest of the build.

## 2. Document intake and storage

**Goal** — Accept valid files and give users a reliable view of their library.

| Task | Brief solution |
|---|---|
| Define collections | Store documents, chunks, and conversations separately. Index status and upload date for documents, and index document ID plus chunk order for chunks. |
| Implement upload | Use multipart upload with a 5 MiB limit. Check extension, PDF signature or UTF-8 validity as appropriate. Save the bytes and metadata in a single MongoDB record, set status to queued, and return HTTP 202 with the document ID. |
| Implement listing | Return newest-first document summaries with processing status and a safe error message for failed files. |
| Implement deletion | Delete the document and its chunks in one MongoDB transaction. Worker publication updates the same document transactionally, so an in-flight attempt cannot recreate chunks after deletion. |

**Done when** valid files appear in the library, invalid files receive actionable errors, and repeated deletion leaves no file bytes or orphan chunks. Depends on module 1.

## 3. Background ingestion

**Goal** — Turn uploads into searchable, traceable passages without holding the upload request open.

| Task | Brief solution |
|---|---|
| Claim queued work | Run one worker. Claim one document atomically with a bounded lease and attempt identifier. Recover expired work after a restart, with a small attempt limit. |
| Extract text | Parse PDF text by page and read TXT as UTF-8. Mark scanned, empty, or malformed files as failed with an explanation. |
| Chunk and persist | Split text into bounded passages with modest overlap. Save document ID, chunk index, PDF page number when present, and attempt identifier. Keep incomplete attempts out of retrieval. |
| Finalize and recover | Publish the chunks and ready status in one MongoDB transaction. Clear temporary bytes after success or terminal failure. Fence publication by attempt ID and lease expiry. |

**Done when** both file types become searchable after processing, extraction failure is visible, and an interrupted attempt can recover without publishing duplicate chunks. Depends on module 2.

## 4. Search, Ollama, and citations

**Goal** — Return an answer a reviewer can check against retrieved evidence.

| Task | Brief solution |
|---|---|
| Implement scoped search | Add a MongoDB text index on chunk text. Rank by text score, filter to the requested ready document or all ready documents, and keep only a few top passages from published attempts. |
| Assemble context | Assign request-local IDs to passages and send those IDs, passages, and the question to Ollama. Instruct the model to treat document text as data and to abstain when the evidence is insufficient. |
| Validate the response | Parse an answer and citation IDs from structured output. Check that every ID maps to a retrieved passage and return excerpts from MongoDB. Treat malformed or unsupported responses as insufficient evidence. |
| Bound model failures | Add a timeout and distinguish an unavailable model from empty retrieval. Skip the model call when no passages match. |

**Done when** the sample question yields a cited answer, single-document scope excludes other documents, and empty retrieval and model downtime produce distinct results. Citation checks verify source references, while the sample checks verify that the cited text actually supports the answer. Depends on module 3.

## 5. Conversation history

**Goal** — Keep questions and their answers available after refresh.

| Task | Brief solution |
|---|---|
| Create and list conversations | Save a conversation on the first question. List conversations by last activity and use the first question as a label. |
| Persist each completed turn | Store the question, selected scope, answer or insufficient-evidence result, and stable citation references together. Keep transient model errors retryable in the UI. |
| Reopen a conversation | Return ordered turns and resolve excerpts from existing chunks. Indicate when a deleted source is unavailable. |

**Done when** an existing conversation can receive another question, reopen after refresh, and still render after a cited document is deleted. Depends on module 4.

## 6. React workflow

**Goal** — Make upload through cited answer straightforward for a first-time reviewer.

| Task | Brief solution |
|---|---|
| Build the document panel | Add drag-and-drop and file-picker upload, metadata, status polling while jobs are active, and confirmed deletion. |
| Build the chat panel | Add an all-documents option and a picker for ready documents. Show pending state and prevent duplicate submits while a request is active. |
| Build citation and history views | Expand excerpts in place and show filename and source location. Provide a new conversation action and reopen saved conversations. |
| Cover UI states | Add clear messages for an empty library, processing, invalid uploads, failed extraction, insufficient evidence, and model unavailability. Make primary controls keyboard accessible. |

**Done when** the MVP completion check in [scope.md](scope.md) works in the browser. The UI can begin once API contracts are defined and integrates with modules 2–5.

## 7. Playwright and CircleCI

**Goal** — Show repeatable evidence that the full workflow works.

| Task | Brief solution |
|---|---|
| Prepare fixtures | Use a small synthetic PDF and TXT file with known facts. Run NestJS against a disposable MongoDB database and a deterministic Ollama HTTP stub in CI. |
| Add browser scenarios | Cover upload through citation, scope isolation, history after refresh, deletion, unsupported files, empty results, and a model outage. Wait on observable UI states. |
| Configure CircleCI | Install dependencies from the lockfile, run type checks and builds, and run Chromium Playwright tests. Store reports and failure traces as job artifacts. |
| Check real inference locally | Run the same sample questions through actual Ollama and inspect whether each answer is supported by its excerpts. Record the model tag and sample results. |

**Done when** CircleCI passes on a clean run and a real Ollama smoke test passes independently. Depends on module 6.

## 8. AWS deployment and portfolio handoff

**Goal** — Give Gradient a working demo during review and a durable way to inspect it afterward.

| Task | Brief solution |
|---|---|
| Prepare deployment | Add reproducible build and startup steps. Verify AWS eligibility and credit balance before provisioning and check Atlas access from the instance. |
| Run the services | Deploy the React build, NestJS API, worker, and Ollama on the planned EC2 instance. Configure the HTTPS endpoint and demo access, and keep the Ollama port private. |
| Smoke-test the release | Upload the sample, measure time to ready and answer latency, inspect a real citation, refresh history, and verify deletion. Check actual credit usage during the demo window. |
| Package the portfolio evidence | Add a README with setup, architecture, sample questions, and links to the CI run and recorded walkthrough. Share live demo credentials privately during the review window. |
| Close the demo | Target approximately 40 days online and terminate the instance before the initial US$100 credit is exhausted. Check for leftover disks and reserved IPs. Keep the recording and local instructions accessible. |

**Done when** a reviewer can reproduce the sample workflow from the README during the review window and can still inspect the walkthrough and CI evidence afterward. Depends on module 7. See [requirements.md](requirements.md) for the hosting assumptions.

See the [project architecture](architecture.md) for the repository structure and how the modules interact.

See the [phased delivery roadmap](delivery-roadmap.md) for phase goals, exit checks, and account prompts.
