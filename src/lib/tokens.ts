export function conversationKey(systemPrompt: string, messages: Array<{ id: string }>): string {
  return `${systemPrompt}\n${messages.map((message) => message.id).join("\n")}`;
}
