import type { AnalyzeAttachment, AttachedFile } from "./attachments.js";
import type { FileAnalysis } from "./fileAnalysis.js";
import { routeFileText } from "./fileRouting.js";
import type { ChatMessage } from "../types";

let worker: Worker | undefined;
const tasks = new Map<string, { resolve: (value: FileAnalysis) => void; reject: (reason: Error) => void }>();

export const analyzeAttachment: AnalyzeAttachment = file => new Promise((resolve, reject) => {
  if (!worker) {
    worker = new Worker(new URL("./fileAnalysis.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ id: string; analysis?: FileAnalysis }>) => {
      const task = tasks.get(data.id);
      tasks.delete(data.id);
      if (data.analysis) task?.resolve(data.analysis);
      else task?.reject(new Error("File analysis failed"));
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = undefined;
      for (const task of tasks.values()) task.reject(new Error("The file reader could not start"));
      tasks.clear();
    };
  }
  tasks.set(file.id, { resolve, reject });
  worker.postMessage(file);
});

// File text lives only in memory for the current session. It is never saved
// with the chat, so reloading the page forgets it.
const store = new Map<string, AttachedFile[]>();

export function rememberFiles(messageId: string, files: AttachedFile[]) {
  store.set(messageId, files);
}

export function forgetFiles(messages: ChatMessage[]) {
  for (const message of messages) store.delete(message.id);
}

export function filesForMessage(message: ChatMessage) {
  return (message.attachments ?? []).map(info => store.get(message.id)?.find(file => file.id === info.id) ?? info);
}

export function hasFileText(message: ChatMessage): boolean {
  const kept = store.get(message.id);
  return !!message.attachments?.every(info => kept?.some(f => f.id === info.id));
}

export function contextForTurn(history: ChatMessage[], text: string, pending: ReturnType<typeof filesForMessage>) {
  let previous: ChatMessage | undefined;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === "user") {
      previous = history[i];
      break;
    }
  }
  const files = [...new Map([...history.flatMap(filesForMessage), ...pending].map(file => [file.id, file])).values()];
  return routeFileText(text, files, new Set(pending.map(file => file.id)), previous?.content,
    new Set(previous?.attachments?.map(file => file.id)));
}
