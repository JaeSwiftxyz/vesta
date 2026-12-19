import { formatUsd } from "./pricing";
import type { ChatSession } from "../types";

export function downloadChatMarkdown(chat: ChatSession): void {
  const lines = [`# ${chat.title}`, "", `Model: ${chat.model}`, ""];
  if (chat.systemPrompt.trim()) {
    lines.push("## System", "", chat.systemPrompt.trim(), "");
  }
  for (const message of chat.messages) {
    const who =
      message.role === "user" ? "You" : message.modelId ? `Assistant (${message.modelId})` : "Assistant";
    lines.push(`## ${who}`, "", message.content || "", "");
    if (message.attachments?.length) lines.push(`Attached files: ${message.attachments.map(f => f.name).join(", ")}`, "");
  }
  lines.push(
    "## Costs",
    "",
    `Last reply: ${chat.lastReplyUsd == null ? "none yet" : chat.lastReplyCostUnknown ? "Unknown" : formatUsd(chat.lastReplyUsd)}`,
    `This chat: ${formatUsd(chat.spentUsd || 0)}`,
    ""
  );

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName(chat.title)}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

function safeName(title: string): string {
  const cleaned = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return (cleaned || "chat").slice(0, 80);
}
