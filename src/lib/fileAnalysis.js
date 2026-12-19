const CHUNK_CHARS = 1600;
const WORDS_PER_CHUNK = 128;
const SAMPLE_ROWS = 3;

export const delimiterFor = name => /\.csv$/i.test(name) ? "," : /\.tsv$/i.test(name) ? "\t" : null;

// Offsets refer to the original text, so the index can serve excerpts without
// keeping a second copy of all the cells.
export function* delimitedRows(text, delimiter) {
  let start = 0;
  let field = 0;
  let cells = [];
  let quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (char === '"' && (quoted || i === field)) {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
      continue;
    }
    const lineEnd = char === "\n" || char === "\r" || char === undefined;
    if (char !== undefined && (quoted || (!lineEnd && char !== delimiter))) continue;
    const raw = text.slice(field, i);
    const trimmed = raw.trimEnd();
    cells.push(trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length > 1
      ? trimmed.slice(1, -1).replace(/""/g, '"') : raw);
    if (lineEnd) {
      if (i > start || cells.length > 1) yield { cells, start, end: i };
      if (char === "\r" && text[i + 1] === "\n") i++;
      start = i + 1;
      cells = [];
    }
    field = i + 1;
  }
}

export function* fileTerms(text) {
  for (const match of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)) {
    if (match[0].length <= 80) yield match[0].toLowerCase();
  }
}

function termHash(term) {
  let hash = 2166136261;
  for (let i = 0; i < term.length; i++) hash = Math.imul(hash ^ term.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function termBits(term) {
  const hash = termHash(term);
  const mask = WORDS_PER_CHUNK * 32 - 1;
  return [hash & mask, (hash >>> 14) & mask];
}

function indexChunks(text, chunks) {
  const index = new Uint32Array(chunks.length * WORDS_PER_CHUNK);
  for (const [chunk, [start, end]] of chunks.entries()) {
    const offset = chunk * WORDS_PER_CHUNK;
    for (const term of fileTerms(text.slice(start, end))) {
      for (const bit of termBits(term)) index[offset + (bit >>> 5)] |= 1 << (bit & 31);
    }
  }
  return index;
}

// The bit index only nominates candidates. Verify matches against the source
// before deciding that a prompt references a file.
export function matchingChunks(text, { chunks, index }, terms) {
  if (!terms.length || !chunks.length) return [];
  const masks = terms.map(termBits);
  const frequency = masks.map(() => 0);
  const ranked = [];
  for (let i = 0; i < chunks.length; i++) {
    const offset = i * WORDS_PER_CHUNK;
    const matching = [];
    for (const [term, [a, b]] of masks.entries()) {
      if ((index[offset + (a >>> 5)] & (1 << (a & 31))) && (index[offset + (b >>> 5)] & (1 << (b & 31)))) {
        matching.push(term);
        frequency[term]++;
      }
    }
    if (matching.length) ranked.push({ i, matching });
  }
  // Rare terms should outrank a word that appears throughout the file.
  const weights = frequency.map(count => 1 + Math.log2(chunks.length / Math.max(1, count)));
  const wanted = new Map(terms.map((term, i) => [term, weights[i]]));
  return ranked.map(({ i, matching }) => ({ i, score: matching.reduce((sum, term) => sum + weights[term], 0) }))
    .sort((a, b) => b.score - a.score).slice(0, 24)
    .flatMap(({ i }) => {
      const [start, end] = chunks[i];
      const excerpt = text.slice(start, Math.min(end, start + 32_000));
      const matches = new Set([...fileTerms(excerpt)].filter(term => wanted.has(term)));
      const score = [...matches].reduce((sum, term) => sum + wanted.get(term), 0);
      return score ? [{ start, end: start + excerpt.length, score }] : [];
    }).sort((a, b) => b.score - a.score);
}

const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const typeOf = value => number.test(value) && Number.isFinite(Number(value)) ? "number"
  : /^(true|false)$/i.test(value) ? "boolean"
  : /^\d{4}-\d{2}-\d{2}(?:T\S+)?$/.test(value) && Number.isFinite(Date.parse(value)) ? "date" : "text";

function analyzeTable(text, delimiter) {
  const rows = delimitedRows(text, delimiter);
  const header = rows.next().value;
  const columns = [];
  const samples = [];
  const chunks = [];
  let rowCount = 0;
  let chunkStart;
  let chunkEnd = 0;
  const columnAt = i => columns[i] ??= {
    name: header?.cells[i]?.trim() || `Column ${i + 1}`, types: new Set(), values: new Set(),
    nonEmpty: 0, numeric: 0, min: Infinity, max: -Infinity, sum: 0,
  };
  header?.cells.forEach((_, i) => columnAt(i));
  for (const { cells, start, end } of rows) {
    rowCount++;
    if (samples.length < SAMPLE_ROWS) samples.push(cells.map(cell => cell.slice(0, 180)));
    chunkStart ??= start;
    chunkEnd = end;
    if (end - chunkStart >= CHUNK_CHARS) {
      chunks.push([chunkStart, end]);
      chunkStart = undefined;
    }
    cells.forEach((cell, i) => {
      const column = columnAt(i);
      const value = cell.trim();
      if (!value) return;
      const type = typeOf(value);
      column.types.add(type);
      column.values.add(value);
      column.nonEmpty++;
      if (type !== "number") return;
      const amount = Number(value);
      column.numeric++;
      column.min = Math.min(column.min, amount);
      column.max = Math.max(column.max, amount);
      column.sum += amount;
    });
  }
  if (chunkStart !== undefined) chunks.push([chunkStart, chunkEnd]);
  return { chunks, table: { rowCount, samples, columns: columns.map(column => ({
    name: column.name,
    type: column.types.size > 1 ? "mixed" : [...column.types][0] ?? "empty",
    nonEmpty: column.nonEmpty,
    ...(column.types.size !== 1 || !column.numeric ? { distinct: column.values.size } : {}),
    ...(column.numeric ? { numeric: { count: column.numeric, min: column.min, max: column.max,
      sum: Number.isFinite(column.sum) ? column.sum : null,
      mean: Number.isFinite(column.sum) ? column.sum / column.numeric : null } } : {}),
  })) } };
}

function textChunks(text) {
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + CHUNK_CHARS, text.length);
    if (end < text.length) {
      const line = text.lastIndexOf("\n", end);
      const space = text.lastIndexOf(" ", end);
      const boundary = line > start + CHUNK_CHARS / 2 ? line : space;
      if (boundary > start) end = boundary + 1;
    }
    chunks.push([start, end]);
    start = end;
  }
  return chunks;
}

function jsonShape(name, text) {
  if (!/\.json$/i.test(name)) return;
  try {
    const value = JSON.parse(text);
    const keys = Object.keys((Array.isArray(value) ? value[0] : value) ?? {}).slice(0, 30);
    if (Array.isArray(value)) return `JSON array with ${value.length} items. First item keys: ${JSON.stringify(keys)}`;
    if (value && typeof value === "object") return `JSON object keys: ${JSON.stringify(keys)}`;
    return `JSON value: ${value === null ? "null" : typeof value}`;
  } catch {
    return "JSON could not be parsed. Excerpts are from the original text.";
  }
}

export function analyzeFile(name, text) {
  const delimiter = delimiterFor(name);
  const { chunks, table } = delimiter ? analyzeTable(text, delimiter) : { chunks: textChunks(text) };
  return { chunks, index: indexChunks(text, chunks), table, summary: jsonShape(name, text) };
}
