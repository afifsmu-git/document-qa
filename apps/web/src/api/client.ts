export type DocumentStatus = "queued" | "processing" | "ready" | "failed" | "deleting";
export interface LibraryDocument {
  id: string;
  name: string;
  size: number;
  uploadedAt: string;
  status: DocumentStatus;
  error?: string;
}

export interface Citation {
  id: string;
  documentId: string;
  name: string;
  page?: number;
  chunk: number;
  excerpt?: string;
}

export interface Turn {
  id: string;
  question: string;
  answer: string;
  outcome: "answered" | "insufficient_evidence";
  citations: Citation[];
}

export interface ConversationSummary { id: string; title: string }
export interface Conversation extends ConversationSummary { turns: Turn[] }

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    options?.signal?.throwIfAborted();
    throw new Error("Could not reach the server. Try again.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (body?.code === "MODEL_UNAVAILABLE") {
      throw new Error("Ollama is unavailable. Try your question again when the model is running.");
    }
    const message = Array.isArray(body?.message) ? body.message.join(" ") : body?.message;
    throw new Error(typeof message === "string" ? message : `Request failed (${response.status}). Try again.`);
  }
  return response.status === 204 ? undefined as T : response.json();
}

export const api = {
  documents: () => request<LibraryDocument[]>("/documents"),
  upload(file: File) {
    const body = new FormData();
    body.append("file", file);
    return request<LibraryDocument>("/documents", { method: "POST", body });
  },
  deleteDocument: (id: string) => request<void>(`/documents/${encodeURIComponent(id)}`, { method: "DELETE" }),
  conversations: () => request<ConversationSummary[]>("/conversations"),
  conversation: (id: string) => request<Conversation>(`/conversations/${encodeURIComponent(id)}`),
  ask(question: string, documentId: string | null, conversationId: string | null, signal: AbortSignal) {
    return request<Conversation>("/ask", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, documentId, conversationId }),
    });
  },
};
