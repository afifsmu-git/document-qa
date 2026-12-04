# Project requirements

## Goal

Build a portfolio app that answers questions about uploaded documents and lets reviewers inspect the source passages. Demonstrate Gradient’s full stack, automated browser testing, CI, and a working AWS deployment with Ollama.

## Required stack

| Technology | Use |
|---|---|
| React and TypeScript | Upload, document management, chat, citations, and history |
| NestJS, Node.js, and TypeScript | HTTP API and background ingestion worker |
| MongoDB | Document metadata, temporary upload bytes, searchable chunks, and conversations |
| MongoDB Atlas Free | Hosted MongoDB for the AWS demo |
| Ollama | Generate answers through its HTTP API, using `qwen2.5:1.5b` for local development and `qwen3:4b-instruct-2507-q4_K_M` on EC2 |
| Playwright | Browser coverage of the core workflow and failure states |
| CircleCI | Run type checking, builds, and Playwright on commits |
| AWS EC2 | Run the React build, NestJS API, worker, and Ollama for the live demo |
| Git | Maintain the code, setup instructions, and reviewable implementation history |

## Functional requirements

- Accept drag-and-drop and file-picker uploads of text-based PDF and UTF-8 TXT files. Show the filename, size, upload date, and processing status.
- Acknowledge uploads after saving them durably. Process accepted uploads in the background and store extracted chunks with their source locations.
- Accept questions scoped to one ready document or all ready documents. Use MongoDB text search to retrieve passages.
- Send retrieved passages to Ollama. Require citations for supported answers and validate returned citation IDs against the passages sent with that request. Show an explicit insufficient-evidence result when retrieval or answer validation fails.
- Save conversations and allow them to be reopened. Render source excerpts and PDF page numbers where available.
- Delete documents and their chunks. Mark citations to deleted documents as unavailable in saved conversations.
- Show clear loading, no-results, unsupported-file, processing-failure, and model-unavailable states.

## Hosting and AWS plan

Develop locally. For the portfolio review, deploy one Linux On-Demand EC2 `m7i-flex.large` in US East (Ohio), with a 20 GiB gp3 disk and one public IPv4 address. Serve the React build and API through one HTTPS endpoint. Protect the demo with a shared credential and bind Ollama to loopback. Use Atlas Free for the database. Keep deployment credentials and database access settings outside the repository.

Target **approximately 40 days online 24/7 at US$0 out of pocket**, using the initial US$100 credit on an eligible AWS Free Plan account. The baseline estimate is approximately US$99 for 40 days at US$0.096 per compute hour, US$0.005 per public IPv4 hour, and prorated storage for a 20 GiB gp3 disk. This assumes light demo traffic and no additional paid services. Confirm the initial credit balance before launch, track usage during the demo, and end the deployment before the credit is exhausted. The Free Plan ends after six months from account opening or when credits run out, whichever comes first.

Record the demo while EC2 is running. After the review window, terminate the demo instance, verify that its disk was removed, and release any reserved public IP. Keep the walkthrough and local setup instructions available.

- [AWS Free Tier](https://aws.amazon.com/free/)
- [EC2 Free Tier eligibility](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html)
- [AWS Pricing Calculator](https://calculator.aws/#/createCalculator/EC2)
- [EBS pricing](https://aws.amazon.com/ebs/pricing/)
- [Public IPv4 pricing](https://aws.amazon.com/vpc/pricing/)

See the [project architecture](architecture.md) for the workspace layout, module boundaries, and deployment topology.
