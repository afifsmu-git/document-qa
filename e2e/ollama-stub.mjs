import { createServer } from "node:http";

let behavior = "normal";
let delayedRequests = 0;
const supportedBehaviors = ["normal", "unavailable", "invalid-citation", "delayed"];
const facts = [
  { question: /when .*workshop.*open|both .*opening times/i, span: "9:30 a.m." },
  { question: /both .*opening times/i, span: "11 a.m." },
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
      return respond(res, 200, { status: "ok", delayedRequests });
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
    if (behavior === "delayed") {
      delayedRequests++;
      const timer = setTimeout(() => respond(res, 503, { error: "Delayed model" }), 60_000);
      res.once("close", () => {
        clearTimeout(timer);
        delayedRequests--;
      });
      return;
    }
    const { question, evidence } = JSON.parse(request.messages.find((message) => message.role === "user").content);
    const ids = facts.flatMap(({ question: pattern, span }) => {
      const passage = pattern.test(question) && evidence.find(({ text }) => text.includes(span));
      return passage ? [behavior === "invalid-citation" ? 999 : passage.id] : [];
    });
    const answer = { evidence: ids };
    return respond(res, 200, { message: { role: "assistant", content: JSON.stringify(answer) }, done: true });
  } catch {
    return respond(res, 400, { error: "Invalid model request" });
  }
});

server.listen(Number(process.env.E2E_STUB_PORT ?? 11435), "127.0.0.1");
