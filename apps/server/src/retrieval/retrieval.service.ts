import { Injectable, NotFoundException } from "@nestjs/common";
import { ObjectId } from "mongodb";
import { Database } from "../database";
import type { StoredChunk, StoredDocument } from "../documents/document.store";

export interface PassageReference {
  chunkId: ObjectId;
  documentId: ObjectId;
  name: string;
  page?: number;
  chunk: number;
}

export interface SearchPassage {
  reference: PassageReference;
  text: string;
}

const MAX_PASSAGES = 5;

@Injectable()
export class RetrievalService {
  private readonly documents;
  private readonly chunks;

  constructor(database: Database) {
    this.documents = database.db.collection<StoredDocument>("documents");
    this.chunks = database.db.collection<StoredChunk>("chunks");
  }

  async search(question: string, documentId: ObjectId | null): Promise<SearchPassage[]> {
    if (documentId && !await this.documents.findOne({ _id: documentId, status: "ready" }, { projection: { _id: 1 } })) {
      throw new NotFoundException("The selected document is no longer available. Choose another document.");
    }
    const words = question.match(/[\p{L}\p{N}]+/gu);
    if (!words?.length) return [];
    const results = await this.chunks.aggregate<StoredChunk & { _id: ObjectId; document: { name: string } }>([
      { $match: { $text: { $search: words.join(" ") }, ...(documentId ? { documentId } : {}) } },
      { $sort: { score: { $meta: "textScore" }, _id: 1 } },
      {
        $lookup: {
          from: "documents",
          localField: "documentId",
          foreignField: "_id",
          pipeline: [{ $match: { status: "ready" } }, { $project: { name: 1 } }],
          as: "document",
        },
      },
      { $unwind: "$document" },
      { $limit: MAX_PASSAGES },
    ]).toArray();

    return results.map((result) => ({
      reference: {
        chunkId: result._id,
        documentId: result.documentId,
        name: result.document.name,
        page: result.page,
        chunk: result.index,
      },
      text: result.text,
    }));
  }

  async excerpts(references: PassageReference[]) {
    if (!references.length) return new Map<string, string>();
    const matches = await this.chunks.find(
      { _id: { $in: references.map(({ chunkId }) => chunkId) } },
      { projection: { text: 1 } },
    ).toArray();
    return new Map(matches.map((entry) => [entry._id.toHexString(), entry.text]));
  }
}
