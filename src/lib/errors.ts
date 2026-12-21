export class StatusError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function messageFromErrorPayload(status: number, payload: unknown): string {
  if (status === 429) return "Venice is receiving too many requests. Wait a few seconds and try again.";
  if (status === 402) return "Your Venice balance is too low. Check your Venice account.";
  if (status === 401) return "Venice could not verify your API key. Check your key and try again.";
  if (payload && typeof payload === "object" && "message" in payload) {
    const msg = (payload as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }
  return `Error ${status}: Something went wrong talking to Venice.`;
}

export function errorFromPayload(status: number, payload: unknown) {
  return new StatusError(messageFromErrorPayload(status, payload), status);
}
