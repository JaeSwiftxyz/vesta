import { PlanError, isPlanError } from "../lib/planErrors";
import { Channel, invoke } from "@tauri-apps/api/core";
import { readBalances } from "../../server/balance.js";
import { normalizeModelList } from "../../server/veniceModels.js";
import { desktop } from "../config/mode";
import { messageFromErrorPayload } from "../lib/errors";
import { browserToken, requestSignal } from "./credentials";

const paths = { models: "models", balance: "api_keys/rate_limits", chat: "chat/completions" };
type Route = keyof typeof paths;

function failed(status: unknown) {
  if (isPlanError(status)) return new PlanError();
  if (status === 499) return new DOMException("Stopped", "AbortError");
  return new Error(messageFromErrorPayload(typeof status === "number" ? status : 503, null));
}

async function direct(route: Route, payload?: object, signal?: AbortSignal) {
  const token = browserToken();
  if (!token) throw failed(401);
  const res = await fetch("https://api.venice.ai/api/v1/" + paths[route], {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(payload && { "Content-Type": "application/json" }),
    },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, requestSignal()]) : requestSignal(),
    body: payload ? JSON.stringify(payload) : undefined,
  }).catch((error) => { throw failed(error.name === "AbortError" ? 499 : 503); });
  if (!res.ok) {
    if (route === "chat" && isPlanError(await res.json().catch(() => null))) throw new PlanError();
    throw failed(res.status);
  }
  return res;
}

async function read(route: "models" | "balance") {
  if (desktop) return invoke(route).catch((code) => { throw failed(code); });
  return (await direct(route)).json().catch(() => { throw failed(502); });
}

export async function models() {
  const data = await read("models");
  return normalizeModelList(data?.data ?? data);
}

export async function balance() {
  return readBalances(await read("balance"));
}

export async function chat(payload: object, signal: AbortSignal) {
  if (!desktop) return direct("chat", payload, signal);
  signal.throwIfAborted();
  const output = new Channel<number[]>();
  const stop = () => void invoke("stop");
  signal.addEventListener("abort", stop, { once: true });
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      output.onmessage = (bytes) => {
        if (bytes.length) controller.enqueue(new Uint8Array(bytes));
        else controller.close();
      };
      void invoke("chat", { payload, output })
        .catch((code) => controller.error(failed(code)))
        .finally(() => signal.removeEventListener("abort", stop));
    },
    cancel: stop,
  });
  return new Response(stream);
}
