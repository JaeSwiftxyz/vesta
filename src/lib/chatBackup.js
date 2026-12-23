// Backup files come from outside the app, so only known fields with the right types are kept.
const text = v => typeof v === "string";
const num = v => Number.isFinite(v);
const bool = v => typeof v === "boolean";
const object = v => !!v && typeof v === "object" && !Array.isArray(v);
const usage = v => object(v) && num(v.promptTokens) && num(v.completionTokens);
const webAddress = v => text(v) && /^https?:\/\//i.test(v) && URL.canParse(v);
const attachment = v => object(v) && text(v.id) && text(v.name) && text(v.kind) && num(v.size) && num(v.chars) && num(v.tokens);

const messageExtras = { modelId: text, servedModelId: text, usage, costUsd: num, costUnknown: bool, fallbackFrom: text,
  refusalRetried: bool, searchFee: num, searchUncertain: bool, webOff: bool, completed: bool };
const chatExtras = { presetId: v => v === null || text(v), spentUsd: num, lastReplyUsd: v => v === null || num(v),
  lastReplyCostUnknown: bool, meterKey: text, meterTokens: num, temperature: num, maxTokens: v => v === null || num(v),
  autoIntent: object };

function bad() {
  throw new Error("This file is not a Vesta chat backup.");
}

const keep = (source, rules) => Object.fromEntries(
  Object.entries(rules).filter(([key, ok]) => ok(source[key])).map(([key]) => [key, source[key]]));

function list(value, ok) {
  const items = Array.isArray(value) ? value.filter(ok) : [];
  return items.length ? items : undefined;
}

function message(m) {
  if (!object(m) || !text(m.id) || !["system", "user", "assistant"].includes(m.role) || !text(m.content) || !num(m.createdAt)) bad();
  const images = list(m.images, v => text(v) && v.startsWith("data:image/"));
  const attachments = list(m.attachments, attachment);
  const sources = list(m.sources, webAddress);
  return { id: m.id, role: m.role, content: m.content, createdAt: m.createdAt, ...keep(m, messageExtras),
    ...(images && { images }), ...(attachments && { attachments }), ...(sources && { sources }) };
}

function chat(c) {
  if (!object(c) || ![c.id, c.title, c.model, c.systemPrompt].every(text) || !num(c.createdAt) || !num(c.updatedAt) ||
    !Array.isArray(c.messages)) bad();
  return { id: c.id, title: c.title, model: c.model, systemPrompt: c.systemPrompt, createdAt: c.createdAt,
    updatedAt: c.updatedAt, usage: usage(c.usage) ? c.usage : { promptTokens: 0, completionTokens: 0 },
    ...keep(c, chatExtras), messages: c.messages.map(message) };
}

export function makeBackup(chats) {
  return JSON.stringify({ app: "vesta", version: 1, chats: chats.filter(c => c.messages.length || c.systemPrompt.trim()) });
}

export function readBackup(raw) {
  let data;
  try { data = JSON.parse(raw); } catch { bad(); }
  if (data?.app !== "vesta" || data.version !== 1 || !Array.isArray(data.chats)) bad();
  return data.chats.map(chat);
}
