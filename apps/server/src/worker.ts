import "reflect-metadata";
import { Logger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { setTimeout as delay } from "node:timers/promises";
import { DocumentStorageModule, DocumentStore } from "./documents/document.store";
import { DocumentContentError, extractPassages } from "./ingestion/extract";

@Module({ imports: [DocumentStorageModule] })
class WorkerModule {}

const logger = new Logger("IngestionWorker");

async function run() {
  const shutdown = new AbortController();
  const stop = () => shutdown.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const app = await NestFactory.createApplicationContext(WorkerModule, { abortOnError: false });
  try {
    const store = app.get(DocumentStore);
    logger.log("Ingestion worker ready");
    while (!shutdown.signal.aborted) {
      try {
        const job = await store.claim();
        if (job) {
          try {
            const passages = await extractPassages(job.document);
            if (!passages.length) {
              throw new DocumentContentError("No selectable text was found. Upload a text-based PDF or TXT file.");
            }
            await store.publish(job, passages);
          } catch (error) {
            if (!(error instanceof DocumentContentError)) throw error;
            await store.fail(job, error.message);
          }
          continue;
        }
      } catch (error) {
        logger.warn(`Ingestion attempt could not finish (${error instanceof Error ? error.name : "unknown error"}). The lease allows retry.`);
      }
      await delay(1000, undefined, { signal: shutdown.signal }).catch((error: unknown) => {
        if (!shutdown.signal.aborted) throw error;
      });
    }
  } finally {
    await app.close();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

run().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : "Could not start the ingestion worker.");
  process.exitCode = 1;
});
