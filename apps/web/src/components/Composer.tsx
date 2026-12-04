import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SendIcon } from "./icons";

interface Props {
  onSend: (question: string) => Promise<boolean>;
  onCancel: () => void;
  pending: boolean;
  disabled: boolean;
}

export function Composer({ onSend, onCancel, pending, disabled }: Props) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 220)}px`;
  }, [text]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending || disabled || !text.trim()) return;
    if (await onSend(text.trim())) setText("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form className="composer" onSubmit={submit}>
      <div className="composer-box">
        <textarea ref={ref} rows={1} maxLength={1000} value={text} aria-label="Question"
          placeholder={disabled ? "Add a ready document to ask a question" : "Ask about your documents…"}
          disabled={disabled} readOnly={pending} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
        {pending ? (
          <button key="cancel" type="button" className="ghost-btn" onClick={(event) => { event.preventDefault(); onCancel(); }}>Cancel</button>
        ) : (
          <button key="send" type="submit" className="send-btn" disabled={disabled || !text.trim()} aria-label="Send question">
            <SendIcon width={18} height={18} />
          </button>
        )}
      </div>
      <p className="composer-hint"><kbd>Enter</kbd> to send · <kbd>Shift</kbd>+<kbd>Enter</kbd> for a new line</p>
    </form>
  );
}
