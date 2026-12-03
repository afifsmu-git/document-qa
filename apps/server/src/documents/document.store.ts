import { Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
import { Binary, ObjectId } from "mongodb";
import { Database } from "../database";

export interface StoredDocument {
  _id: ObjectId;
  name: string;
  size: number;
  uploadedAt: Date;
  status: "queued" | "processing" | "ready" | "failed" | "deleting";
  error?: string;
  bytes?: Binary;
  kind: "pdf" | "txt";
  attempts?: number;
  leaseUntil?: Date;
  attemptId?: ObjectId;
}

export interface Passage {
  page?: number;
  text: string;
}

export interface StoredChunk extends Passage {
  documentId: ObjectId;
  index: number;
}

export interface IngestionJob {
  document: StoredDocument;
  attemptId: ObjectId;
}

export type DocumentMetadata = Pick<StoredDocument, "_id" | "name" | "size" | "uploadedAt" | "status" | "error">;

const MAX_ATTEMPTS = 3;
const LEASE_MS = 120_000;

@Injectable()
export class DocumentStore implements OnApplicationBootstrap {
  private readonly documents;
  private readonly chunks;

  constructor(private readonly database: Database) {
    this.documents = database.db.collection<StoredDocument>("documents");
    this.chunks = database.db.collection<StoredChunk>("chunks");
  }

  async onApplicationBootstrap() {
    await this.documents.createIndex({ uploadedAt: -1, _id: -1 });
    await this.documents.createIndex({ status: 1, uploadedAt: 1 });
    await this.documents.createIndex({ status: 1, leaseUntil: 1 });
    await this.chunks.createIndex({ documentId: 1, index: 1 }, { unique: true });
    await this.chunks.createIndex({ text: "text" });
  }

  list() {
    return this.documents.find<DocumentMetadata>({}, {
      projection: { name: 1, size: 1, uploadedAt: 1, status: 1, error: 1 },
      sort: { uploadedAt: -1, _id: -1 },
    }).toArray();
  }

  async insert(document: StoredDocument) {
    await this.documents.insertOne(document);
  }

  async delete(id: ObjectId) {
    await this.database.transaction(async (session) => {
      // Write the same document as publication so the two operations cannot race.
      await this.documents.deleteOne({ _id: id }, { session });
      await this.chunks.deleteMany({ documentId: id }, { session });
    });
  }

  async claim(): Promise<IngestionJob | null> {
    const now = new Date();
    await this.documents.updateMany(
      { status: "processing", leaseUntil: { $lte: now }, attempts: { $gte: MAX_ATTEMPTS } },
      {
        $set: { status: "failed", error: "Processing was interrupted repeatedly. Upload the file again." },
        $unset: { bytes: "", leaseUntil: "", attemptId: "" },
      },
    );
    const attemptId = new ObjectId();
    const document = await this.documents.findOneAndUpdate({
      $or: [
        { status: "queued" },
        { status: "processing", leaseUntil: { $lte: now }, attempts: { $lt: MAX_ATTEMPTS } },
      ],
    }, {
      $set: { status: "processing", attemptId, leaseUntil: new Date(now.getTime() + LEASE_MS) },
      $inc: { attempts: 1 },
    }, { sort: { uploadedAt: 1, _id: 1 }, returnDocument: "after" });
    return document ? { document, attemptId } : null;
  }

  async publish(job: IngestionJob, passages: Passage[]) {
    await this.database.transaction(async (session) => {
      const result = await this.documents.updateOne(this.activeAttempt(job), {
        $set: { status: "ready" },
        $unset: { bytes: "", error: "", leaseUntil: "", attemptId: "" },
      }, { session });
      if (!result.matchedCount) return;
      await this.chunks.insertMany(passages.map((passage, position) => ({
        ...passage,
        documentId: job.document._id,
        index: position + 1,
      })), { session });
    });
  }

  async fail(job: IngestionJob, error: string) {
    await this.documents.updateOne(this.activeAttempt(job), {
      $set: { status: "failed", error },
      $unset: { bytes: "", leaseUntil: "", attemptId: "" },
    });
  }

  private activeAttempt({ document, attemptId }: IngestionJob) {
    return { _id: document._id, status: "processing" as const, attemptId, leaseUntil: { $gt: new Date() } };
  }
}

@Module({ providers: [Database, DocumentStore], exports: [Database, DocumentStore] })
export class DocumentStorageModule {}
