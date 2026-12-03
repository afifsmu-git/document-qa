# Project architecture

Use one npm workspace with a React client and a modular NestJS backend. The backend has separate HTTP and background worker entry points. Both run on one EC2 instance for the demo and can be scaled independently as demand grows.

## Repository structure

```text
project_qa/
├── apps/
│   ├── web/
│   │   └── src/
│   │       ├── app/                 # Routes and app shell
│   │       ├── features/
│   │       │   ├── documents/       # Upload, list, status, delete
│   │       │   ├── chat/            # Questions, answers, citations
│   │       │   └── history/         # Conversation list and reopening
│   │       └── api/                 # HTTP client and error handling
│   └── server/
│       └── src/
│           ├── main.ts             # NestJS HTTP entry point
│           ├── worker.ts           # Background ingestion entry point
│           ├── documents/          # Upload, metadata, deletion
│           ├── ingestion/          # Job claiming, parsing, chunking
│           ├── retrieval/          # MongoDB search and scoping
│           ├── chat/               # Ask flow, prompts, citation checks
│           ├── conversations/      # Save and reopen conversations
│           └── ollama/             # HTTP client and timeouts
├── e2e/                            # Playwright tests and fixtures
├── .circleci/config.yml
├── plan/
├── package.json                     # Workspace scripts
└── README.md
```

Keep controllers, services, and schemas within their owning NestJS modules. Use a typed frontend HTTP client. Extract shared contracts when maintaining duplicate API types becomes a burden.

## Request and worker flows

| Flow | Responsibilities |
|---|---|
| Upload | The API validates the file, durably stores its bytes and queued status in MongoDB, and returns HTTP 202 with the document ID. The UI polls while processing is active. |
| Ingest | The worker claims a job atomically, extracts text, and uses a single MongoDB transaction to publish chunks with source locations and mark the document ready. Bounded leases and attempt identifiers allow recovery and prevent stale publication. |
| Ask | Chat requests scoped passages from retrieval and sends them to Ollama. It validates returned citation IDs against the passages supplied, then saves the turn and returns source excerpts from MongoDB. |
| Delete | Document management atomically removes the document and its chunks in a MongoDB transaction. Publication writes the same document inside its own transaction, so an active worker cannot restore deleted data. Saved conversations mark citations to deleted sources as unavailable. |

## Deployment and growth

- Run the API, ingestion worker, and Ollama as separate processes on one EC2 instance. An HTTPS reverse proxy serves React and routes requests under the API prefix. Bind Ollama to loopback and use MongoDB Atlas Free for persistent data.
- Run local MongoDB as a single-node replica set for transactions. Start with one ingestion worker and use MongoDB for job coordination. Increase the worker count if ingestion develops a backlog.
- Keep the Ollama URL configurable so inference can move to a separate host if it becomes the bottleneck. Keep retrieval behind its module interface so search can improve without changing the chat flow.
- Run Playwright in CircleCI with a disposable MongoDB database and deterministic Ollama stub. Smoke-test real inference separately.

See the [requirements](requirements.md) for AWS credit assumptions and the [module implementation plan](project-plan.md) for tasks and acceptance checks.
