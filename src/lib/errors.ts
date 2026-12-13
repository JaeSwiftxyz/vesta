export function messageFromErrorPayload(status: number, payload: unknown): string {
  if (payload && typeof payload === "object" && "message" in payload) {
    const msg = (payload as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }

  if (status === 429) return "Too many requests, try again in a few seconds.";
  if (status === 402) return "You're out of Venice credits.";
  return `Error ${status}: Something went wrong talking to Venice.`;
}
