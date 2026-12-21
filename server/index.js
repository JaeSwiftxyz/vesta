import { ENDPOINT, cleanBatch } from "../analytics/schema.js";
import { chatRequest } from "../src/lib/chatRequest.js";
import { isPlanError } from "../src/lib/planErrors.js";
import { registerVideo } from "./videoRoutes.js";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readBalances } from "./balance.js";
import { createRecords } from "./records.js";
import { getTextModels } from "./veniceModels.js";

dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env") });

function envPort(name, fallback) {
  const raw = process.env[name];
  if (raw == null || String(raw).trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return fallback;
  return n;
}

function authorizationHeader(key) {
  return ["Bearer", key].join(" ");
}

const HOST = "127.0.0.1";
const PORT = envPort("VENICE_CHAT_PORT", 8787);
const WEB_PORT = envPort("VENICE_CHAT_WEB_PORT", 5173);
const VENICE_BASE = "https://api.venice.ai/api/v1";
const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const CHATS_FILE = path.join(DATA_DIR, "chats.local.json");
const records = createRecords(DATA_DIR);

const app = express();
app.use(
  cors({
    origin: [`http://127.0.0.1:${WEB_PORT}`, `http://localhost:${WEB_PORT}`],
  })
);
app.use(express.json({ limit: "12mb" }));

function getApiKey() {
  const key = process.env.VENICE_API_KEY?.trim();
  return key || "";
}

registerVideo(app, getApiKey, [`http://127.0.0.1:${WEB_PORT}`, `http://localhost:${WEB_PORT}`]);

function friendlyError(status, bodyText) {
  let code = "";
  let message = bodyText || "Unknown error";

  try {
    const parsed = JSON.parse(bodyText);
    code = String(parsed?.error?.code || parsed?.code || "").toUpperCase();
    message =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.error ||
      message;
    if (typeof message !== "string") {
      message = JSON.stringify(message);
    }
  } catch {
    // keep raw text
  }

  const detail = String(message || "").trim();
  let plain = `Error ${status}: ${detail || "Venice rejected the request."}`;
  if (status === 401 && code.includes("PRO_ONLY")) {
    plain = "401 PRO_ONLY_MODEL: This model needs a paid plan.";
  } else if (status === 402 || code.includes("INSUFFICIENT_BALANCE")) {
    plain = "402: You're out of balance.";
  } else if (status === 429) {
    plain = "429: Too many requests, try again in a few seconds.";
  } else if (status === 401 && !getApiKey()) {
    plain = "401: No API key found. Open the .env file in the project folder and paste your Venice key after VENICE_API_KEY=";
  } else if (status === 401) {
    plain = "401: Venice rejected the API key. Check the value in the .env file in the project folder.";
  }
  if (detail && !plain.includes(detail)) plain = `${plain} Venice said: ${detail}`;
  return { status, message: plain };
}

function redact(value) {
  if (typeof value !== "string") return value;
  const key = getApiKey();
  if (!key) return value;
  return value.split(key).join("[redacted]");
}

function analyticsOn() {
  return !["off", "0", "false", "no"].includes(String(process.env.VESTA_ANALYTICS ?? "").trim().toLowerCase());
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, hasKey: Boolean(getApiKey()), analytics: analyticsOn() });
});

// Anonymous usage counts. Only batches that pass the shared allowlist are forwarded.
app.post("/api/track", (req, res) => {
  res.status(204).end();
  const batch = analyticsOn() ? cleanBatch(req.body, "local") : null;
  if (!batch) return;
  fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(batch),
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
});

app.get("/api/models", async (_req, res) => {
  const key = getApiKey();
  if (!key) {
    return res.status(401).json({
      message: "401: No API key found. Open the .env file in the project folder and paste your Venice key after VENICE_API_KEY=",
    });
  }

  try {
    const payload = await getTextModels(key);
    res.json(payload);
  } catch (error) {
    if (error?.bodyText) {
      const err = friendlyError(error.status || 500, error.bodyText);
      return res.status(err.status).json({ message: err.message });
    }
    res.status(500).json({ message: redact(`Could not reach Venice: ${error.message}`) });
  }
});

app.get("/api/balance", async (_req, res) => {
  const key = getApiKey();
  if (!key) {
    return res.status(401).json({
      usd: null,
      diem: null,
      message: "401: No API key found. Open the .env file in the project folder and paste your Venice key after VENICE_API_KEY=",
    });
  }

  try {
    const response = await fetch(`${VENICE_BASE}/api_keys/rate_limits`, {
      headers: { Authorization: authorizationHeader(key) },
    });
    const text = await response.text();
    if (!response.ok) {
      const err = friendlyError(response.status, text);
      return res.status(err.status).json({ usd: null, diem: null, message: err.message });
    }
    const json = JSON.parse(text);
    const parsed = readBalances(json);
    if (!parsed.ok) {
      console.log(`Venice rate_limits shape: ${redact(JSON.stringify(json))}`);
    }
    res.json({ usd: parsed.usd, diem: parsed.diem });
  } catch (error) {
    res.status(500).json({
      usd: null,
      diem: null,
      message: redact(`Could not reach Venice: ${error.message}`),
    });
  }
});

app.get("/api/spend", async (_req, res) => {
  try {
    res.json(await records.readSpend());
  } catch {
    res.status(500).json({ message: "Could not read the all-time total." });
  }
});

app.post("/api/spend", async (req, res) => {
  const video = req.body?.addVideoUsd !== undefined;
  const addUsd = Number(video ? req.body.addVideoUsd : req.body?.addUsd);
  if (!Number.isFinite(addUsd) || addUsd < 0 || (video && typeof req.body.addVideoUsd !== "number")) {
    return res.status(400).json({ message: "Missing a cost to add." });
  }
  try {
    res.json(await (video ? records.addVideoSpend(addUsd) : records.addSpend(addUsd)));
  } catch {
    res.status(500).json({ message: "Could not save the all-time total." });
  }
});

app.get("/api/presets", async (_req, res) => {
  try {
    res.json(await records.readPresets());
  } catch {
    res.status(500).json({ message: "Could not read system prompt presets." });
  }
});

app.put("/api/presets", async (req, res) => {
  try {
    res.json(await records.savePresets(req.body?.presets));
  } catch {
    res.status(500).json({ message: "Could not save system prompt presets." });
  }
});

app.post("/api/chat", async (req, res) => {
  const key = getApiKey();
  if (!key) {
    return res.status(401).json({
      message: "401: No API key found. Open the .env file in the project folder and paste your Venice key after VENICE_API_KEY=",
    });
  }

  const { model, messages, stream = true, temperature, maxTokens } = req.body || {};
  if (!model || !Array.isArray(messages)) {
    return res.status(400).json({ message: "Missing model or messages." });
  }

  const { web, effort } = req.body;
  const payload = chatRequest({ model, messages, stream, temperature, maxTokens, web, effort });

  try {
    const response = await fetch(`${VENICE_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: authorizationHeader(key),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      try {
        if (isPlanError(JSON.parse(text))) return res.status(response.status).json({ code: "PRO_ONLY_MODEL" });
      } catch { /* Non-JSON error. */ }
      const err = friendlyError(response.status, text);
      return res.status(err.status).json({ message: err.message });
    }

    if (!stream) {
      const data = await response.json();
      return res.json(data);
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    req.on("close", () => {
      try {
        reader.cancel();
      } catch {
        // ignore
      }
    });

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(decoder.decode(value, { stream: true }));
    }
    res.end();
  } catch (error) {
    if (!res.headersSent) {
      res.status(500).json({ message: redact(`Could not reach Venice: ${error.message}`) });
    } else {
      res.end();
    }
  }
});

app.get("/api/chats", async (_req, res) => {
  try {
    const raw = await fs.readFile(CHATS_FILE, "utf8");
    res.type("json").send(raw);
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.json({ chats: [], activeId: null });
    }
    res.status(500).json({ message: "Could not read saved chats." });
  }
});

app.put("/api/chats", async (req, res) => {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const payload = {
      chats: Array.isArray(req.body?.chats) ? req.body.chats : [],
      activeId: req.body?.activeId ?? null,
      updatedAt: new Date().toISOString(),
    };
    await fs.writeFile(CHATS_FILE, JSON.stringify(payload, null, 2), "utf8");
    res.json({ ok: true });
  } catch {
    res.status(500).json({ message: "Could not save chats." });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`Venice helper listening on http://${HOST}:${PORT} (this PC only)`);
});
