# Phased delivery roadmap

## Project goal

Ship a reviewable Document Q&A app that demonstrates Gradient's stack through one complete workflow. A reviewer uploads a sample PDF, sees it become ready, asks a scoped question, checks its source passage, and reopens the saved conversation. The portfolio evidence includes the repository, a passing CircleCI run, a live AWS demo, and a recording that remains available after shutdown.

Follow the [requirements](requirements.md), [MVP scope](scope.md), and [architecture](architecture.md). The [module implementation plan](project-plan.md) contains detailed engineering tasks. Complete each phase's exit checks before moving on.

## Phase 0 — Baseline the frontend and contract

**Goal** — Start backend work from a verified frontend and one agreed API contract.

- Preserve the implemented React/Vite/TypeScript UI and upstream MIT attribution. Run the frontend build from the workspace root.
- Review the [typed client](../apps/web/src/api/client.ts) alongside the [documented API](../README.md#nestjs-integration). Confirm upload and deletion responses, document states, conversation and citation shapes, null scopes, and the model-unavailable error code.
- Prepare synthetic PDF and UTF-8 TXT fixtures with known facts. Write sample questions with expected source passages and a question deliberately unsupported by the fixtures.

**Exit check** — The frontend builds, the fixture questions have expected outcomes, and each frontend request has a corresponding backend contract. The build already passed when the frontend was delivered. Live API integration is pending.

**Accounts** — None. Build and exercise this phase locally.

## Phase 1 — Run the backend and make uploads durable

**Goal** — Upload a valid file through React and see its queued document record survive an API restart.

- Create the NestJS/Node.js/TypeScript workspace, API and worker entry points, local MongoDB configuration, a health endpoint, and a credentials-free environment template.
- Implement document metadata, multipart upload, the document list, and initial indexes. Enforce the 5 MiB limit and validate actual PDF or UTF-8 content on the server.
- Persist temporary file bytes with the queued record before returning HTTP 202. Wire the Vite proxy to the real API and check the frontend error display.

**Exit check** — Both fixture types appear in the UI after upload and remain queued after restarting the API with the worker stopped. Invalid, empty, and oversized files produce actionable errors and create no queued records.

**Accounts** — None. Use local MongoDB.

## Phase 2 — Complete background ingestion and document lifecycle

**Goal** — Turn queued files into searchable passages and reliably remove them when a user deletes a document.

- Implement atomic job claims, bounded leases, retries, PDF extraction by page, UTF-8 text extraction, chunking, and MongoDB text indexing.
- Publish chunks and ready status together in one MongoDB transaction. Clean up temporary bytes. Show failed extraction for scanned, empty, or malformed PDFs.
- Delete documents and chunks atomically, and verify that retries and in-flight processing cannot restore deleted passages. Use a local single-node replica set to exercise the same transactions as the demo.

**Exit check** — PDF and TXT become ready with the expected source locations. Killing and restarting a worker during processing does not publish duplicate chunks. Deleting ready and in-flight documents leaves neither searchable chunks nor upload bytes.

**Accounts** — None.

## Phase 3 — Deliver cited Q&A and conversation history

**Goal** — Complete the full product workflow with real local Ollama.

- Implement MongoDB text retrieval for a selected ready document or all ready documents. Pass only selected passages and request-local citation IDs to Ollama using qwen2.5:1.5b.
- Validate citation IDs against the supplied passages. Accept an exact answer span from a cited passage and return excerpts from storage. Handle insufficient evidence separately from malformed responses and model downtime. Use the documented frontend states and API contract.
- Save ordered conversation turns, expose history and detail endpoints, and resolve saved citations when reopening a chat. Show references to deleted passages as unavailable.
- Check the React flow on desktop and mobile, including upload progress, keyboard navigation, citation expansion, and retry after Ollama is restarted.

**Exit check** — Real Ollama answers the fixture questions with citations a reviewer can verify. Scope excludes unrelated documents, an unsupported question returns insufficient evidence, and model downtime is retryable. Refreshing the browser reopens the conversation with its citations.

**Accounts** — None. Local Ollama does not need a key.

## Phase 4 — Make verification repeatable

**Goal** — Run the build and critical browser workflows on a fresh CI executor.

- Add Playwright fixtures backed by a disposable MongoDB database and deterministic Ollama HTTP stub. Cover upload to citation, one-document scope, reopening after refresh, source deletion, invalid files, insufficient evidence, and model outage.
- Configure CircleCI to install from the lockfile, build the packages, run Playwright, and retain reports or traces. Use observable UI states for waits.
- Run the fixed sample questions separately with real Ollama and capture expected excerpts plus observed extraction and answer latency.

**Exit check** — A clean CircleCI run passes and the real-model smoke test independently demonstrates grounding on the fixtures.

**Account prompt** — Request GitHub repository access when publishing the code and CircleCI authorization when wiring the pipeline. The verification pipeline uses test credentials only.

## Phase 5 — Deploy and verify on AWS

**Goal** — Put the reviewed build online at a working HTTPS URL and start the credit-funded demo window.

- Provision the agreed Linux EC2 m7i-flex.large in US East (N. Virginia) with a 20 GiB gp3 disk and public IPv4. Confirm the initial US$100 credit and record the launch date, credit balance, and planned shutdown date.
- Create the Atlas Free cluster and a database user scoped to the app. Allow the EC2 public IP and place the connection string in server-side configuration. Deploy the React build, NestJS API, worker, and Ollama.
- Set up public-IP HTTPS with automated certificate renewal, shared reviewer access, and a loopback-only Ollama endpoint. Verify process restarts, reviewer access, and certificate renewal. Run the full fixture workflow against the deployed app.
- Update the README with local setup and CI evidence. Record a short walkthrough showing upload, cited Q&A, and reopened history. Share the live URL and reviewer credential through separate channels.

**Exit check** — An external reviewer can reach the HTTPS URL and complete the sample workflow with real Ollama. The recorded walkthrough and passing CI run are available.

**Account prompt** — Request AWS Free Plan setup and MFA immediately before provisioning, and Atlas Free setup when configuring the hosted database. Create the SSH key locally and configure Atlas and reviewer credentials in their respective environments. Keep private keys, database connection strings, and reviewer passwords out of chat and source control.

## Phase 6 — Operate the demo and close it cleanly

**Goal** — Keep the demo online for about 40 days within the initial AWS credit and preserve the portfolio after shutdown.

- Check actual credit usage after deployment and periodically afterward. The baseline estimate is approximately US$99 for 40 days. End the deployment before credits are exhausted.
- Check the public URL, certificate renewal, and sample workflow during the review window. Use synthetic documents for public demonstrations.
- Terminate the EC2 instance and verify removal of its storage and release of any reserved public IP. Remove stale Atlas network access and retire the demo credential. Update the README to direct reviewers to the recording, passing CI run, and local setup once the live URL closes.

**Exit check** — The deployment closes within the credit budget and a reviewer can still inspect the code, CI evidence, and recording.
