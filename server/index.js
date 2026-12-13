import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const PREFERRED_MODELS = [
  "deepseek-v4-1-flash-1017-uncensored",
  "venice-uncensored-1-2",
  "glm-5-3-flash-uncensored",
];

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

  if (status === 401 && code.includes("PRO_ONLY")) {
    return { status, message: "This model needs a Venice Pro plan, pick another model." };
  }
  if (status === 402 || code.includes("INSUFFICIENT_BALANCE")) {
    return { status, message: "You're out of Venice credits." };
  }
  if (status === 429) {
    return { status, message: "Too many requests, try again in a few seconds." };
  }
  if (status === 401 && !getApiKey()) {
    return {
      status,
      message: "No API key found. Open .env in this project and paste your Venice key after VENICE_API_KEY=",
    };
  }
  if (status === 401) {
    return {
      status,
      message: "Venice rejected the API key. Check the value in .env (do not share it).",
    };
  }

  return { status, message: `Error ${status}: ${message}` };
}

function redact(value) {
  if (typeof value !== "string") return value;
  const key = getApiKey();
  if (!key) return value;
  return value.split(key).join("[redacted]");
}

function isTextModel(model) {
  const type = String(model?.type || model?.model_spec?.type || "").toLowerCase();
  if (type.includes("image") || type.includes("audio") || type.includes("embedding") || type.includes("tts") || type.includes("asr")) {
    return false;
  }
  const id = String(model?.id || "").toLowerCase();
  if (id.includes("embed") || id.includes("tts") || id.includes("whisper") || id.includes("image") || id.includes("flux") || id.includes("sdxl")) {
    return false;
  }
  return true;
}

function supportsVision(model) {
  const caps = model?.model_spec?.capabilities || model?.capabilities || {};
  return Boolean(
    caps.supportsVision ||
      caps.vision ||
      caps.supports_vision ||
      model?.supports_vision ||
      model?.supportsVision
  );
}

function extractPricing(model) {
  const pricing = model?.model_spec?.pricing || model?.pricing || {};
  const input =
    Number(pricing?.input?.usd ?? pricing?.input ?? pricing?.prompt ?? pricing?.input_cost_per_token) || 0;
  const output =
    Number(pricing?.output?.usd ?? pricing?.output ?? pricing?.completion ?? pricing?.output_cost_per_token) || 0;

  // Venice docs often list USD per 1M tokens. If values look like per-token tiny decimals, keep as-is.
  // If values are like 0.50, treat as USD per 1M tokens.
  const looksPerMillion = input >= 0.01 || output >= 0.01 || pricing?.input?.usd != null || pricing?.output?.usd != null;

  return {
    inputPerMillionUsd: looksPerMillion ? input : input * 1_000_000,
    outputPerMillionUsd: looksPerMillion ? output : output * 1_000_000,
    raw: pricing,
  };
}

function normalizeModel(model) {
  return {
    id: model.id,
    name: model?.model_spec?.name || model?.name || model.id,
    supportsVision: supportsVision(model),
    pricing: extractPricing(model),
    preferred: PREFERRED_MODELS.includes(model.id),
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, hasKey: Boolean(getApiKey()) });
});

app.get("/api/models", async (_req, res) => {
  const key = getApiKey();
  if (!key) {
    return res.status(401).json({
      message: "No API key found. Open .env in this project and paste your Venice key after VENICE_API_KEY=",
    });
  }

  try {
    const response = await fetch(`${VENICE_BASE}/models`, {
      headers: { Authorization: authorizationHeader(key) },
    });
    const text = await response.text();
    if (!response.ok) {
      const err = friendlyError(response.status, text);
      return res.status(err.status).json({ message: err.message });
    }

    const data = JSON.parse(text);
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
    const textModels = list.filter(isTextModel).map(normalizeModel);

    textModels.sort((a, b) => {
      const ai = PREFERRED_MODELS.indexOf(a.id);
      const bi = PREFERRED_MODELS.indexOf(b.id);
      if (ai !== -1 || bi !== -1) {
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      }
      return a.id.localeCompare(b.id);
    });

    res.json({
      defaultModel: PREFERRED_MODELS.find((id) => textModels.some((m) => m.id === id)) || textModels[0]?.id || "",
      models: textModels,
    });
  } catch (error) {
    res.status(500).json({ message: redact(`Could not reach Venice: ${error.message}`) });
  }
});

app.post("/api/chat", async (req, res) => {
  const key = getApiKey();
  if (!key) {
    return res.status(401).json({
      message: "No API key found. Open .env in this project and paste your Venice key after VENICE_API_KEY=",
    });
  }

  const { model, messages, stream = true } = req.body || {};
  if (!model || !Array.isArray(messages)) {
    return res.status(400).json({ message: "Missing model or messages." });
  }

  try {
    const response = await fetch(`${VENICE_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: authorizationHeader(key),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        stream: Boolean(stream),
        venice_parameters: {
          include_venice_system_prompt: false,
        },
      }),
    });

    if (!response.ok) {
      const text = await response.text();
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
