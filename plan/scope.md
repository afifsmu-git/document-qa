# Project scope

## MVP

| Feature | Minimum behavior |
|---|---|
| Upload and list | Upload one PDF or TXT file at a time by dropping it or choosing it. Show name, size, upload date, and status. |
| Background ingestion | Extract selectable PDF text or read UTF-8 text, split it into chunks, and save the chunks. Refresh status while the upload is being processed. |
| Ask a question | Choose one ready document or search all ready documents. Submit a question and receive a single response. |
| Inspect citations | Open a cited excerpt and see its document name and page or chunk number. Show insufficient evidence when the library cannot support an answer. |
| Reopen history | Start a conversation, keep asking questions, and reopen it after refreshing. |
| Delete a document | Confirm deletion, remove the document from search, and show its previous citations as unavailable. |
| Handle failures | Show useful feedback for invalid uploads, failed extraction, empty search results, and an unavailable model. |
| Review the project | Provide a sample document, a passing CircleCI run with Playwright, a temporary AWS demo, and a recorded walkthrough. |

The MVP serves one reviewer or developer at a time behind a shared demo credential. Start with a 5 MiB file limit, a small sample library, and one background worker.

## Deferred features

OCR for scanned PDFs, embeddings, semantic ranking, model streaming, conversation titles and search, user accounts, roles, multi-user workspaces, and permanent cloud hosting.

## Completion check

A reviewer can upload the sample PDF, watch it become ready, ask a question, open a citation that supports the answer, refresh and reopen the conversation, then delete the document and confirm it disappears from search. A question with no supporting passage and a stopped Ollama instance each produce distinct feedback.
