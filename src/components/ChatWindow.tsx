import { standalone, tagline } from "../config/mode";
import { useEffect, useRef, type ReactNode } from "react";
import type { ChatMessage, VeniceModel } from "../types";
import { MessageBubble } from "./MessageBubble";
import { RetryRow } from "./RetryRow";

export function ChatWindow({
  messages,
  empty,
  streaming,
  models,
  onRetry,
}: {
  messages: ChatMessage[];
  empty?: ReactNode;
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
    return empty ?? (
      <div className="empty-state">
        <h1>Vesta</h1>
        <p>{tagline}</p>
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
        <RetryRow key={last.id} models={models} currentModel={last.servedModelId || last.modelId} onRetry={onRetry} />
      )}
      <div ref={endRef} />
    </div>
  );
}
