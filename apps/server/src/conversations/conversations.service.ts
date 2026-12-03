import { ConflictException, Injectable, NotFoundException, OnApplicationBootstrap } from "@nestjs/common";
import { ObjectId } from "mongodb";
import { Database } from "../database";
import { RetrievalService, type PassageReference } from "../retrieval/retrieval.service";

export interface SavedTurn {
  question: string;
  documentId: ObjectId | null;
  answer: string;
  outcome: "answered" | "insufficient_evidence";
  citations: PassageReference[];
}

interface Conversation {
  _id: ObjectId;
  title: string;
  updatedAt: Date;
  turns: (SavedTurn & { id: string })[];
}

const MAX_TURNS = 100;

function summary({ _id, title }: Pick<Conversation, "_id" | "title">) {
  return { id: _id.toHexString(), title };
}

@Injectable()
export class ConversationsService implements OnApplicationBootstrap {
  private readonly conversations;

  constructor(database: Database, private readonly retrieval: RetrievalService) {
    this.conversations = database.db.collection<Conversation>("conversations");
  }

  async onApplicationBootstrap() {
    await this.conversations.createIndex({ updatedAt: -1, _id: -1 });
  }

  async list() {
    const conversations = await this.conversations.find<Pick<Conversation, "_id" | "title">>({}, {
      projection: { title: 1 },
      sort: { updatedAt: -1, _id: -1 },
    }).toArray();
    return conversations.map(summary);
  }

  async assertWritable(id: ObjectId) {
    const conversation = await this.conversations.findOne({ _id: id }, { projection: { turns: { $slice: [MAX_TURNS - 1, 1] } } });
    if (!conversation) throw new NotFoundException("Conversation not found.");
    if (conversation.turns.length) throw new ConflictException("This conversation is full. Start a new chat.");
  }

  async get(id: ObjectId) {
    const conversation = await this.conversations.findOne({ _id: id });
    if (!conversation) throw new NotFoundException("Conversation not found.");
    return this.present(conversation);
  }

  async save(id: ObjectId | null, result: SavedTurn) {
    const updatedAt = new Date();
    const turn = { id: new ObjectId().toHexString(), ...result };
    if (!id) {
      const conversation: Conversation = {
        _id: new ObjectId(),
        title: Array.from(result.question.replace(/\s+/gu, " ")).slice(0, 70).join(""),
        updatedAt,
        turns: [turn],
      };
      await this.conversations.insertOne(conversation);
      return this.present(conversation);
    }
    const conversation = await this.conversations.findOneAndUpdate(
      { _id: id, [`turns.${MAX_TURNS - 1}`]: { $exists: false } },
      { $push: { turns: turn }, $max: { updatedAt } },
      { returnDocument: "after" },
    );
    if (!conversation) {
      await this.assertWritable(id);
      throw new ConflictException("The conversation changed. Retry your question.");
    }
    return this.present(conversation);
  }

  private async present(conversation: Conversation) {
    const excerpts = await this.retrieval.excerpts(conversation.turns.flatMap((turn) => turn.citations));
    return {
      ...summary(conversation),
      turns: conversation.turns.map(({ id, question, answer, outcome, citations }) => ({
        id,
        question,
        answer,
        outcome,
        citations: citations.map((citation) => {
          const chunkId = citation.chunkId.toHexString();
          return {
            id: chunkId,
            documentId: citation.documentId.toHexString(),
            name: citation.name,
            page: citation.page,
            chunk: citation.chunk,
            excerpt: excerpts.get(chunkId),
          };
        }),
      })),
    };
  }
}
