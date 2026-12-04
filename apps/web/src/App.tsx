import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Conversation, type ConversationSummary, type LibraryDocument } from "./api/client";
import { Composer } from "./components/Composer";
import { Markdown } from "./components/Markdown";
import { DocumentsPanel } from "./features/documents/DocumentsPanel";

function rememberConversation(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("chat", id);
  else url.searchParams.delete("chat");
  window.history.replaceState(null, "", url);
}

export default function App() {
  const [documents, setDocuments] = useState<LibraryDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [libraryError, setLibraryError] = useState("");
  const [history, setHistory] = useState<ConversationSummary[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [active, setActive] = useState<Conversation | null>(null);
  const [scope, setScope] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [opening, setOpening] = useState(false);
  const [chatError, setChatError] = useState("");
  const [panel, setPanel] = useState<"documents" | "history" | null>(null);
  const chatBusy = useRef(false);
  const pendingRequest = useRef<AbortController | null>(null);
  const libraryRequest = useRef(0);
  const historyRequest = useRef(0);
  const messages = useRef<HTMLDivElement>(null);
  const ready = documents.filter((doc) => doc.status === "ready");
  const selected = ready.some((doc) => doc.id === scope) ? scope : "";

  const refreshDocuments = useCallback(async () => {
    const revision = ++libraryRequest.current;
    try {
      const result = await api.documents();
      if (revision !== libraryRequest.current) return;
      setDocuments(result);
      setLibraryError("");
    } catch (failure) {
      if (revision === libraryRequest.current) setLibraryError((failure as Error).message);
    } finally {
      if (revision === libraryRequest.current) setDocumentsLoading(false);
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    const revision = ++historyRequest.current;
    try {
      const result = await api.conversations();
      if (revision !== historyRequest.current) return;
      setHistory(result);
      setHistoryError("");
    } catch (failure) {
      if (revision === historyRequest.current) setHistoryError((failure as Error).message);
    } finally {
      if (revision === historyRequest.current) setHistoryLoading(false);
    }
  }, []);

  useEffect(() => { void refreshDocuments(); void refreshHistory(); }, [refreshDocuments, refreshHistory]);
  const processing = documents.some((doc) => ["queued", "processing", "deleting"].includes(doc.status));
  useEffect(() => {
    if (!processing) return;
    let stopped = false;
    let timer: number;
    async function poll() {
      if (stopped) return;
      await refreshDocuments();
      if (!stopped) timer = window.setTimeout(poll, 1800);
    }
    timer = window.setTimeout(poll, 1800);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [processing, refreshDocuments]);
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [active, pendingQuestion]);

  const openConversation = useCallback(async (id: string) => {
    if (chatBusy.current) return;
    chatBusy.current = true;
    setOpening(true);
    setPanel(null);
    setChatError("");
    try {
      setActive(await api.conversation(id));
      rememberConversation(id);
    } catch (failure) {
      setChatError((failure as Error).message);
    } finally {
      chatBusy.current = false;
      setOpening(false);
    }
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("chat");
    if (id) void openConversation(id);
  }, [openConversation]);

  async function ask(question: string) {
    if (chatBusy.current || !ready.length) return false;
    chatBusy.current = true;
    const controller = new AbortController();
    pendingRequest.current = controller;
    setPendingQuestion(question);
    setChatError("");
    try {
      const conversation = await api.ask(question, selected || null, active?.id ?? null, controller.signal);
      if (controller.signal.aborted) return false;
      setActive(conversation);
      rememberConversation(conversation.id);
      void refreshHistory();
      return true;
    } catch (failure) {
      if (!controller.signal.aborted) setChatError((failure as Error).message);
      return false;
    } finally {
      chatBusy.current = false;
      pendingRequest.current = null;
      setPendingQuestion("");
    }
  }

  return (
    <div className="workspace">
      <header className="workspace-header">
        <div className="brand"><span className="brand-mark" aria-hidden="true">▤</span>Document Q&A</div>
        <nav aria-label="Workspace panels">
          <button className="ghost-btn docs-toggle" aria-expanded={panel === "documents"} onClick={() => setPanel(panel === "documents" ? null : "documents")}>Documents</button>
          <button className="ghost-btn" aria-expanded={panel === "history"} onClick={() => setPanel(panel === "history" ? null : "history")}>History</button>
        </nav>
      </header>
      <div className="workspace-body">
        <aside className={`sidebar library ${panel === "documents" ? "panel-open" : ""}`} aria-label="Documents">
          <DocumentsPanel documents={documents} loading={documentsLoading} error={libraryError}
            onRetry={() => void refreshDocuments()}
            upload={async (file) => { await api.upload(file); await refreshDocuments(); }}
            remove={async (id) => {
              await api.deleteDocument(id);
              setDocuments((items) => items.filter((doc) => doc.id !== id));
              if (scope === id) setScope("");
              await refreshDocuments();
            }} />
        </aside>
        <main className="chat">
          <header className="chat-header">
            <h1 className="chat-title">{active?.title ?? "New conversation"}</h1>
            <label className="scope">Search in
              <select value={selected} disabled={Boolean(pendingQuestion) || !ready.length} onChange={(event) => setScope(event.target.value)}>
                <option value="">All ready documents</option>
                {ready.map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
              </select>
            </label>
          </header>
          <div className="messages" ref={messages} aria-busy={Boolean(pendingQuestion) || opening}>
            {!active?.turns.length && !pendingQuestion && <div className="empty">
              <div className="empty-logo" aria-hidden="true">▤</div>
              <h2>Ask about your documents</h2>
              <p>{ready.length ? "Ask a question and open the cited passages to check the answer." : "Upload a PDF or text file to start a conversation."}</p>
            </div>}
            <div className="thread">
              {active?.turns.map((turn) => <section key={turn.id} className="turn" aria-label="Question and answer">
                <div className="message user"><div className="bubble-wrap"><div className="bubble"><p className="user-text">{turn.question}</p></div></div></div>
                {turn.outcome === "insufficient_evidence"
                  ? <p className="msg-error muted">There isn’t enough evidence in the selected documents to answer this question.</p>
                  : <Markdown content={turn.answer} />}
                {turn.citations.map((citation, index) => {
                  const available = citation.excerpt && (documentsLoading || Boolean(libraryError) || documents.some((doc) => doc.id === citation.documentId && doc.status === "ready"));
                  return <details className="citation" key={citation.id}>
                    <summary>[{index + 1}] {citation.name} · {citation.page != null ? `Page ${citation.page}` : `Chunk ${citation.chunk}`}</summary>
                    <blockquote>{available ? citation.excerpt : "Source passage unavailable."}</blockquote>
                  </details>;
                })}
              </section>)}
              {pendingQuestion && <div className="message user"><div className="bubble-wrap"><div className="bubble"><p className="user-text">{pendingQuestion}</p></div></div></div>}
              {(pendingQuestion || opening) && <p role="status">{opening ? "Opening conversation…" : "Finding passages and generating an answer…"}</p>}
              {chatError && <p role="alert" className="msg-error">{chatError}</p>}
            </div>
          </div>
          <Composer key={active?.id ?? "new"} onSend={ask} onCancel={() => pendingRequest.current?.abort()} pending={Boolean(pendingQuestion)} disabled={!ready.length || opening} />
        </main>
        {panel === "history" && <aside className="sidebar history panel-open" aria-label="History">
          <h2>History</h2>
          <button className="new-chat" disabled={Boolean(pendingQuestion) || opening} onClick={() => { setActive(null); rememberConversation(null); setChatError(""); setPanel(null); }}>New chat</button>
          {historyLoading && <p role="status">Loading history…</p>}
          {historyError && <div role="alert" className="msg-error">{historyError} <button className="ghost-btn small" onClick={() => void refreshHistory()}>Retry</button></div>}
          {!historyLoading && !historyError && !history.length && <p className="conv-empty">No saved conversations yet.</p>}
          <div className="conv-list">{history.map((item) => <div className={`conv ${active?.id === item.id ? "active" : ""}`} key={item.id}>
            <button className="conv-title" disabled={Boolean(pendingQuestion) || opening} onClick={() => void openConversation(item.id)}>{item.title}</button>
          </div>)}</div>
        </aside>}
      </div>
    </div>
  );
}
