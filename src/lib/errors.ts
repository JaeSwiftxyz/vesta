export function messageFromErrorPayload(status: number, payload: unknown): string {
  if (payload && typeof payload === "object" && "message" in payload) {
    const msg = (payload as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }

  if (status === 429) return "429: Too many requests. Wait a few seconds and try again.";
  if (status === 402) return "402: Your Venice balance is too low. Add credits in your Venice account.";
  if (status === 401) return "401: Venice declined this request. Check your key in Settings and check that your account can use this model.";
  return `Error ${status}: Something went wrong talking to Venice.`;
}
