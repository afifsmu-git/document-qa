import { createServer } from "node:http";

let behavior = "normal";
const supportedBehaviors = ["normal", "unavailable", "invalid-citation"];
const facts = [
  { question: /when .*workshop.*open/i, span: "9:30 a.m." },
  { question: /how long .*borrow/i, span: "14 days" },
];

function respond(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/health") {
      return respond(res, 200, { status: "ok" });
    }
    if (req.method === "POST" && req.url === "/behavior") {
      const body = await readJson(req);
      if (!supportedBehaviors.includes(body.behavior)) return respond(res, 400, { error: "Invalid behavior" });
      behavior = body.behavior;
      return respond(res, 200, { behavior });
    }
    if (req.method !== "POST" || req.url !== "/api/chat") return respond(res, 404, {});
    if (behavior === "unavailable") return respond(res, 503, { error: "Model stopped" });

    const request = await readJson(req);
    const { question, passages } = JSON.parse(request.messages.find((message) => message.role === "user").content);
    const fact = facts.find((item) => item.question.test(question));
    const passage = fact && passages.find(({ text }) => text.includes(fact.span));
    const answer = passage
      ? { answer: fact.span, citations: [behavior === "invalid-citation" ? 999 : passage.id] }
      : { answer: "", citations: [] };
    return respond(res, 200, { message: { role: "assistant", content: JSON.stringify(answer) }, done: true });
  } catch {
    return respond(res, 400, { error: "Invalid model request" });
  }
});

server.listen(Number(process.env.E2E_STUB_PORT ?? 11435), "127.0.0.1");
