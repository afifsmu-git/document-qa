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

function readAnswer(raw: string | null, passages: SearchPassage[]) {
  if (!raw) return null;
  let result: { answer?: unknown; citations?: unknown } | null;
  try {
    result = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof result?.answer !== "string" || !result.answer.trim() || result.answer.length > 2_500 ||
      !Array.isArray(result.citations) || !result.citations.length || result.citations.length > passages.length ||
      !result.citations.every((id) => Number.isInteger(id) && id >= 1 && id <= passages.length)) {
    return null;
  }
  const answer = result.answer.trim();
  const cited = [...new Set<number>(result.citations)].map((id) => passages[id - 1]);
  if (!cited.some(({ text }) => text.includes(answer))) return null;
  return { answer, citations: cited.map(({ reference }) => reference) };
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
    const result = passages.length
      ? readAnswer(await this.ollama.answer(question, passages.map(({ text }) => text)), passages)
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
