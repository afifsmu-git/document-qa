import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, Param, Post } from "@nestjs/common";
import { ObjectId } from "mongodb";
import { ConversationsService, type SavedTurn } from "../conversations/conversations.service";
import { DocumentStorageModule } from "../documents/document.store";
import { OllamaClient } from "../ollama/ollama.client";
import { RetrievalService, type SearchPassage } from "../retrieval/retrieval.service";

function parseId(value: unknown, label: string): ObjectId {
  if (typeof value !== "string" || !/^[a-f0-9]{24}$/i.test(value)) {
    throw new BadRequestException(`Invalid ${label} ID.`);
  }
  return new ObjectId(value);
}

const sentenceSegmenter = new Intl.Segmenter("en", { granularity: "sentence" });

function evidenceFrom(passages: SearchPassage[]) {
  return passages.flatMap(({ reference, text }) =>
    Array.from(sentenceSegmenter.segment(text), ({ segment }) => ({
      text: segment.trim(),
      source: reference.name,
      reference,
    })).filter((item) => item.text),
  );
}

function readAnswer(raw: string | null, evidence: ReturnType<typeof evidenceFrom>) {
  if (!raw) return null;
  let result: { evidence?: unknown } | null;
  try {
    result = JSON.parse(raw);
  } catch {
    return null;
  }
  const ids = result?.evidence;
  if (!Array.isArray(ids) || !ids.length || ids.length > 5 ||
      !ids.every((id) => Number.isInteger(id) && id >= 1 && id <= evidence.length)) return null;

  const excerpts = new Set<string>();
  const citations = new Map<string, SearchPassage["reference"]>();
  for (const id of ids) {
    const { text, reference } = evidence[id - 1];
    excerpts.add(text);
    citations.set(reference.chunkId.toHexString(), reference);
  }
  return { answer: [...excerpts].join("\n\n"), citations: [...citations.values()] };
}

@Injectable()
class ChatService {
  constructor(
    private readonly retrieval: RetrievalService,
    private readonly ollama: OllamaClient,
    private readonly conversations: ConversationsService,
  ) {}

  async ask(question: string, documentId: ObjectId | null, conversationId: ObjectId | null) {
    if (conversationId) await this.conversations.assertWritable(conversationId);
    const passages = await this.retrieval.search(question, documentId);
    const evidence = evidenceFrom(passages);
    const result = evidence.length
      ? readAnswer(await this.ollama.answer(question, evidence.map(({ text, source }) => ({ text, source }))), evidence)
      : null;
    const turn: SavedTurn = result
      ? { question, documentId, outcome: "answered", ...result }
      : { question, documentId, outcome: "insufficient_evidence", answer: "", citations: [] };
    return this.conversations.save(conversationId, turn);
  }
}

@Controller()
class ChatController {
  constructor(private readonly chat: ChatService, private readonly conversations: ConversationsService) {}

  @Get("conversations")
  list() {
    return this.conversations.list();
  }

  @Get("conversations/:id")
  get(@Param("id") id: string) {
    return this.conversations.get(parseId(id, "conversation"));
  }

  @Post("ask")
  @HttpCode(200)
  ask(@Body() body: { question?: unknown; documentId?: unknown; conversationId?: unknown } | null) {
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question || question.length > 1000) throw new BadRequestException("Enter a question between 1 and 1000 characters.");
    return this.chat.ask(
      question,
      body?.documentId == null ? null : parseId(body.documentId, "document"),
      body?.conversationId == null ? null : parseId(body.conversationId, "conversation"),
    );
  }
}

@Module({
  imports: [DocumentStorageModule],
  controllers: [ChatController],
  providers: [ChatService, RetrievalService, OllamaClient, ConversationsService],
})
export class ChatModule {}
