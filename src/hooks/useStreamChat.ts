import { useRef, useState } from "react";
import { streamChat } from "../api";
import type { ChatMessage } from "../types";

function uid(): string {
  return crypto.randomUUID();
}

export function useStreamChat() {
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }

  async function send(options: {
    model: string;
    systemPrompt: string;
    history: ChatMessage[];
    userText: string;
    images?: string[];
    onMessages: (messages: ChatMessage[]) => void;
    onUsage: (promptTokens: number, completionTokens: number) => void;
  }) {
    setError(null);
    const userMessage: ChatMessage = {
      id: uid(),
      role: "user",
      content: options.userText,
      images: options.images?.length ? options.images : undefined,
      createdAt: Date.now(),
    };
    const assistantMessage: ChatMessage = {
      id: uid(),
      role: "assistant",
      content: "",
      createdAt: Date.now(),
    };

    const nextMessages = [...options.history, userMessage, assistantMessage];
    options.onMessages(nextMessages);

    const apiMessages: Array<{
      role: string;
      content:
        | string
        | Array<{ type: string; text?: string; image_url?: { url: string } }>;
    }> = [];

    if (options.systemPrompt.trim()) {
      apiMessages.push({ role: "system", content: options.systemPrompt.trim() });
    }

    for (const msg of [...options.history, userMessage]) {
      if (msg.role === "user" && msg.images?.length) {
        apiMessages.push({
          role: "user",
          content: [
            { type: "text", text: msg.content || " " },
            ...msg.images.map((url) => ({
              type: "image_url",
              image_url: { url },
            })),
          ],
        });
      } else {
        apiMessages.push({ role: msg.role, content: msg.content });
      }
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    let assembled = "";

    try {
      await streamChat({
        model: options.model,
        messages: apiMessages,
        signal: controller.signal,
        handlers: {
          onDelta: (text) => {
            assembled += text;
            const updated = nextMessages.map((m) =>
              m.id === assistantMessage.id ? { ...m, content: assembled } : m
            );
            options.onMessages(updated);
          },
          onUsage: (promptTokens, completionTokens) => {
            options.onUsage(promptTokens, completionTokens);
          },
          onDone: () => {
            setStreaming(false);
            abortRef.current = null;
          },
          onError: (message) => {
            setError(message);
          },
        },
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setStreaming(false);
        return;
      }
      const message = err instanceof Error ? err.message : "Request failed.";
      setError(message);
      if (!assembled) {
        options.onMessages([
          ...options.history,
          userMessage,
          { ...assistantMessage, content: `Sorry: ${message}` },
        ]);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  return { streaming, error, setError, send, stop };
}
