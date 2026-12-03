# Project description

Local-AI Document Q&A is a web app for asking questions about a small collection of PDFs and text files. Upload a document, wait for it to finish processing, and ask a question about that document or the whole collection. Answers link to source excerpts, so you can check the wording in the document and reopen the conversation later.

React provides the interface. NestJS accepts uploads and runs a background worker that extracts text and stores searchable passages in MongoDB. When someone asks a question, the API retrieves relevant passages and sends them to Ollama. A response with insufficient evidence is reported separately from a model outage.

The app runs locally for development and on one AWS EC2 instance during the portfolio demo. Ollama runs alongside the API in both environments. The project demonstrates the stack in Gradient’s junior full-stack posting through a complete workflow, with Playwright browser tests running in CircleCI.
