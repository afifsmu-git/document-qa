import { useRef, useState } from "react";
import type { LibraryDocument } from "../../api/client";

interface Props {
  documents: LibraryDocument[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  upload: (file: File) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export function DocumentsPanel({ documents, loading, error, onRetry, upload, remove }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [working, setWorking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [actionError, setActionError] = useState("");

  async function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setActionError("");
    try {
      await action();
    } catch (failure) {
      setActionError((failure as Error).message);
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  function pick(files: FileList | null) {
    if (!files?.length || busy.current) return;
    const file = files[0];
    if (files.length !== 1 || !/\.(pdf|txt)$/i.test(file.name) || !file.size || file.size > 5 * 1024 ** 2) {
      setActionError("Choose one nonempty PDF or TXT file up to 5 MiB.");
      return;
    }
    void run(() => upload(file));
  }

  return <>
    <h2>Documents</h2>
    <input ref={picker} hidden type="file" accept=".pdf,.txt" onChange={(event) => {
      pick(event.currentTarget.files);
      event.currentTarget.value = "";
    }} />
    <button type="button" className={`upload-zone ${dragging ? "dragging" : ""}`}
      disabled={working}
      onClick={() => picker.current?.click()}
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        pick(event.dataTransfer.files);
      }}>
      <strong>{working ? "Updating library…" : "Drop or choose a file"}</strong>
      <span>PDF or TXT · Up to 5 MiB</span>
    </button>
    {actionError && <p role="alert" className="msg-error">{actionError}</p>}
    {error && <div role="alert" className="msg-error">{error} <button type="button" className="ghost-btn small" onClick={onRetry}>Retry</button></div>}
    {loading && <p role="status" className="conv-empty">Loading documents…</p>}
    {!loading && !error && !documents.length && <p className="conv-empty">No documents yet.</p>}
    <ul className="document-list">
      {documents.map((doc) => <li key={doc.id}>
        <strong title={doc.name}>{doc.name}</strong>
        <div className="document-meta">{(doc.size / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KiB · {new Date(doc.uploadedAt).toLocaleDateString()}</div>
        <div className="document-actions">
          <span className={`status ${doc.status}`}>{doc.status}</span>
          <button type="button" className="ghost-btn small danger" disabled={working || doc.status === "deleting"}
            aria-label={`Delete ${doc.name}`}
            onClick={() => {
              if (window.confirm(`Delete "${doc.name}"?`)) void run(() => remove(doc.id));
            }}>Delete</button>
        </div>
        {doc.error && <p className="msg-error">{doc.error}</p>}
      </li>)}
    </ul>
  </>;
}
