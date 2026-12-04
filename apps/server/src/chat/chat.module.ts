import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, Param, Post, Res } from "@nestjs/common";
import { ObjectId } from "mongodb";
import type { ServerResponse } from "node:http";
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

const EVIDENCE_BUDGET = 1600;
const MAX_STATEMENTS = 12;
const QUERY_STOP_WORDS = new Set("about all and are can could did do does for from give had has have how its may more most much one that the their them then there these they this those was were what when where which who will with would you your".split(" "));

function evidenceFrom(passages: SearchPassage[], question: string) {
  const query = new Set((question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => word.length > 2 && !QUERY_STOP_WORDS.has(word)));
  const evidence = passages.flatMap(({ reference, text }) =>
    Array.from(sentenceSegmenter.segment(text), ({ segment }) => ({
      text: segment.trim(),
      source: reference.name.slice(0, 64),
      reference,
    })).filter((item) => item.text),
  );
  const ranked = evidence.map((item, index) => {
    const words = new Set(item.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    return { index, score: [...query].filter((word) => words.has(word)).length };
  }).sort((a, b) => b.score - a.score || a.index - b.index);

  const picked = new Set<number>();
  let remaining = EVIDENCE_BUDGET;
  for (const { index } of ranked) {
    const { text, source } = evidence[index];
    const cost = text.length + source.length + 32;
    if (cost > remaining) continue;
    picked.add(index);
    remaining -= cost;
    if (picked.size === MAX_STATEMENTS) break;
  }
  return evidence.filter((_item, index) => picked.has(index));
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

  async ask(question: string, documentId: ObjectId | null, conversationId: ObjectId | null, signal: AbortSignal) {
    if (conversationId) await this.conversations.assertWritable(conversationId);
    const passages = await this.retrieval.search(question, documentId);
    signal.throwIfAborted();
    const evidence = evidenceFrom(passages, question);
    const result = evidence.length
      ? readAnswer(await this.ollama.answer(question, evidence.map(({ text, source }) => ({ text, source })), signal), evidence)
      : null;
    signal.throwIfAborted();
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
  async ask(
    @Body() body: { question?: unknown; documentId?: unknown; conversationId?: unknown } | null,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question || question.length > 1000) throw new BadRequestException("Enter a question between 1 and 1000 characters.");

    const controller = new AbortController();
    const disconnect = () => {
      if (!response.writableEnded) controller.abort();
    };
    response.once("close", disconnect);
    if (response.destroyed) disconnect();
    try {
      return await this.chat.ask(
        question,
        body?.documentId == null ? null : parseId(body.documentId, "document"),
        body?.conversationId == null ? null : parseId(body.conversationId, "conversation"),
        controller.signal,
      );
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      response.off("close", disconnect);
    }
  }
}

@Module({
  imports: [DocumentStorageModule],
  controllers: [ChatController],
  providers: [ChatService, RetrievalService, OllamaClient, ConversationsService],
})
export class ChatModule {}
