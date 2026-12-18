import { followUps } from "../lib/followUps";
import type { Thought } from "../hooks/useStreamChat";
import { standalone, tagline } from "../config/mode";
import { useEffect, useRef, type ReactNode } from "react";
import type { ChatMessage, VeniceModel } from "../types";
import { MessageBubble } from "./MessageBubble";
import { RetryRow } from "./RetryRow";

export function ChatWindow({
  thoughts,
  messages,
  empty,
  streaming,
  models,
  onRetry,
  onFollowUp,
}: {
  thoughts: Record<string, Thought>;
  messages: ChatMessage[];
  empty?: ReactNode;
  streaming: boolean;
  models: VeniceModel[];
  onFollowUp?: (text: string) => void;
  onRetry: (modelId: string) => void;
}) {
  const last = messages.at(-1);
  const suggestions = !streaming && onFollowUp && last?.role === "assistant" && last.completed
    ? followUps(last.content, !!last.sources?.length) : [];
  const endRef = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  useEffect(() => {
    if (follow.current || last?.role === "user") endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, streaming, last]);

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
    <div className="messages" aria-live="polite" onScroll={event => {
      const area = event.currentTarget;
      follow.current = area.scrollHeight - area.scrollTop - area.clientHeight < 64;
    }}>
      {messages.map((m) => (
        <MessageBubble key={m.id} message={m} thought={thoughts[m.id]} />
      ))}
      {!!suggestions.length && <div className="follow-ups" role="group" aria-label="Follow-up questions">
        {suggestions.map(text => <button type="button" className="btn btn-ghost" key={text}
          onClick={() => onFollowUp?.(text)}>{text}</button>)}
      </div>}
      {!streaming && last?.role === "assistant" && last.content && (
        <RetryRow key={last.id} models={models} currentModel={last.servedModelId || last.modelId} onRetry={onRetry} />
      )}
      <div ref={endRef} />
    </div>
  );
}
