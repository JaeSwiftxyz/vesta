export function messageFromErrorPayload(status: number, payload: unknown): string {
  if (payload && typeof payload === "object" && "message" in payload) {
    const msg = (payload as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }

  if (status === 429) return "429: Too many requests, try again in a few seconds.";
  if (status === 402) return "402: You're out of balance.";
  if (status === 401) return "401: Venice rejected the request. This model may need a paid plan.";
  return `Error ${status}: Something went wrong talking to Venice.`;
}
