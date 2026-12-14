import { standalone } from "../config/mode";
import { useEffect, useRef } from "react";
import type { ChatMessage, VeniceModel } from "../types";
import { MessageBubble } from "./MessageBubble";
import { RetryRow } from "./RetryRow";

export function ChatWindow({
  messages,
  streaming,
  models,
  onRetry,
}: {
  messages: ChatMessage[];
  streaming: boolean;
  models: VeniceModel[];
  onRetry: (modelId: string) => void;
}) {
  const last = messages.at(-1);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streaming]);

  if (!messages.length) {
    return (
      <div className="empty-state">
        <h1>Venice Chat</h1>
        <p>{standalone ? "Your chats stay on this device. Messages go directly to Venice." : "Private chat on this PC. Your key stays in the helper server, not the browser."}</p>
      </div>
    );
  }

  return (
    <div className="messages" aria-live="polite">
      {messages.map((m) => (
        <MessageBubble key={m.id} message={m} />
      ))}
      {!streaming && last?.role === "assistant" && last.content && (
        <RetryRow key={last.id} models={models} currentModel={last.modelId} onRetry={onRetry} />
      )}
      <div ref={endRef} />
    </div>
  );
}
