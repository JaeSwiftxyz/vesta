import { buildMessageText, fileBlock } from "./attachments.js";
import { delimitedRows, delimiterFor, fileTerms, matchingChunks } from "./fileAnalysis.js";

export const FULL_FILE_CHARS = 48_000;
export const ROUTED_FILE_CHARS = 24_000;

const common = new Set(("a about above across after again all am an and any are as at attached attachment before both by " +
  "can could csv data dataset did do does each else file files find for from give had has have help how i if in into is it its " +
  "list me more most my of on one or our out please say see show so some that the their them then there these they this those " +
  "to tsv two up use using was we were what when where which who why will with would you your json txt pdf markdown " +
  "analyze analyse compare count describe explain read summarize summary total value values row rows column columns results").split(" "));
function queryTerms(text) {
  const quoted = [...text.matchAll(/["'\u201c\u2018]([\p{L}\p{N}])["'\u201d\u2019]/gu)].map(match => match[1].toLowerCase());
  const dataValue = /\b(?:rows?|columns?|records?|values?|equals?|filter)\b/i.test(text);
  const words = [...fileTerms(text)].filter(term => !common.has(term) && (term.length > 1 || (dataValue && /^\d$/.test(term))));
  return [...new Set([...words, ...quoted])].slice(-16);
}
const normalize = text => [...fileTerms(text)].join(" ");
const includesPhrase = (text, phrase) => phrase && ` ${text} `.includes(` ${phrase} `);
const allFiles = /\b(?:all (?:of )?(?:the )?(?:files|attachments|tables|datasets)|each (?:file|table|dataset)|across (?:the|both) (?:files|attachments|tables|datasets)|compare (?:them|both|the two))\b/i;
const dataSummary = /\b(?:the|these|those|my|our|attached|uploaded|provided|this|both)\s+(?:(?:csv|tsv|json|text|source|data)\s+)?(?:files?|datasets?|tables?|documents?|spreadsheets?|rows?|columns?|records?)\b|\b(?:this|these|the|my|our|provided) data\b(?! (?:structures?|types?|formats?|centers?|centres?))|\b(?:attached|uploaded)\b/i;
const briefQuestion = /^(?:(?:can|could|would) you |please )*(?:(?:find |calculate |show (?:me )?|what(?:'s| is| are) )(?:the )?(?:total|counts?|sum|mean|median|average|range|minimum|maximum|outliers?|trends?|missing values|duplicates?|headers)(?:\s+(?:here|for each|by group))?|(?:summarize|analyse|analyze|compare|describe|read)(?: (?:it|this|them|that|both))?)[.!?\s]*$/i;
const followUp = /^(?:(?:why|continue|go on|and then|what else|(?:say|tell me) more)[?!.\s]*$|(?:explain|show|compare|break down) (?:it|that|those|them)\b|(?:and|(?:how|what) about) (?:it|that|them|those|the (?:rest|other ones|total|average|mean|median)|\d{4})[?!.\s]*$)/i;
const newTopic = /^\s*(?:unrelated(?: question)?|new topic|switching topics|on another note)[,:.!?\s]/i;

function findFiles(files, text) {
  const normalized = normalize(text);
  const terms = queryTerms(text);
  const named = files.filter(file => {
    const stem = normalize(file.name.replace(/\.[^.]+$/, ""));
    return includesPhrase(normalized, normalize(file.name)) || (stem.length >= 3 && !common.has(stem) && includesPhrase(normalized, stem));
  });
  return (named.length && !allFiles.test(text) ? named : files).flatMap(file => {
    const columnMatches = file.analysis?.table?.columns.some(column => {
      const name = normalize(column.name);
      return name.length >= 2 && !common.has(name) && includesPhrase(normalized, name);
    });
    const hits = file.analysis ? matchingChunks(file.text, file.analysis, terms) : [];
    return named.includes(file) || columnMatches || hits.length || dataSummary.test(text) || allFiles.test(text) || briefQuestion.test(text)
      ? [{ file, hits }] : [];
  });
}

function excerpts(file, hits, terms) {
  const analysis = file.analysis;
  if (!analysis) return [file.text.slice(0, 1600)];
  if (!analysis.table) {
    const chunks = hits.length ? hits : analysis.chunks.slice(0, 3).map(([start, end]) => ({ start, end }));
    return chunks.map(({ start, end }) => file.text.slice(start, Math.min(end, start + 1600)).trim());
  }
  if (!hits.length) return analysis.table.samples.map(row => JSON.stringify(row));
  const wanted = new Set(terms);
  const matches = [];
  for (const { start, end } of hits) {
    const chunk = file.text.slice(start, end);
    for (const row of delimitedRows(chunk, delimiterFor(file.name))) {
      const matchesInRow = new Set([...fileTerms(chunk.slice(row.start, row.end))].filter(word => wanted.has(word)));
      if (matchesInRow.size) matches.push({ row: row.cells.map(cell => cell.slice(0, 180)), score: matchesInRow.size });
    }
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, 20).map(({ row }) => JSON.stringify(row));
}

function compactFile(file, hits, terms, budget) {
  const table = file.analysis?.table;
  const wanted = new Set(terms);
  const lines = table ? [`${table.rowCount} rows, ${table.columns.length} columns. Column summary:`] :
    [file.analysis?.summary || "Text excerpt from the file."];
  const excerptsLabel = table ? (hits.length ? "Matching rows in column order:" : "Sample rows in column order:") : "Excerpts:";
  let size = lines[0].length;
  if (table) {
    const order = table.columns.map((col, i) => ({ col, i, mentioned: [...fileTerms(col.name)].some(term => wanted.has(term)) }));
    order.sort((a, b) => Number(b.mentioned) - Number(a.mentioned));
    const selected = [];
    for (const { col, i } of order) {
      const { numeric, distinct } = col;
      const line = `${JSON.stringify(col.name.slice(0, 180))} (${col.type}), nonempty ${col.nonEmpty}` +
        (distinct === undefined ? "" : `, distinct ${distinct}`) +
        (numeric ? `, numeric count ${numeric.count}, min ${numeric.min}, max ${numeric.max}, sum ${numeric.sum ?? "unavailable"}, mean ${numeric.mean ?? "unavailable"}` : "");
      if (size + line.length + 1 > budget * 0.62) continue;
      size += line.length + 1;
      selected.push({ i, line });
    }
    lines.push(...selected.sort((a, b) => a.i - b.i).map(({ i, line }) => `${i + 1}. ${line}`));
    if (selected.length < table.columns.length) lines.push("Some columns are omitted from this summary.");
  }
  const rows = excerpts(file, hits, terms);
  if (rows.length) lines.push(excerptsLabel);
  let body = lines.join("\n");
  for (const row of rows) {
    const available = budget - body.length - 1;
    if (available < 64) break;
    if (table && row.length > available) continue;
    body += `\n${row.slice(0, available)}`;
  }
  return body.slice(0, budget);
}

/** Select context only for this turn. Historical messages keep their original text. */
export function routeFileText(text, files, pendingIds = new Set(), previous = "", previousIds = new Set()) {
  const found = !pendingIds.size && newTopic.test(text) ? [] : findFiles(files, text);
  const followsFiles = !found.length && followUp.test(text.trim());
  const inherited = followsFiles && previous ? findFiles(files, previous) : [];
  const selected = new Map([...found, ...inherited].map(match => [match.file.id, match]));
  for (const file of files) {
    if ((pendingIds.has(file.id) || (followsFiles && previousIds.has(file.id))) && !selected.has(file.id)) {
      selected.set(file.id, { file, hits: [] });
    }
  }
  if (!selected.size) return text;
  const missing = [];
  const available = [...selected.values()].filter(({ file }) => {
    if (file.text !== undefined) return true;
    missing.push(file.name);
    return false;
  });
  if (available.reduce((sum, { file }) => sum + file.text.length, 0) < FULL_FILE_CHARS) {
    const full = buildMessageText(text, available.map(({ file }) => file), missing);
    if (full.length - text.length <= FULL_FILE_CHARS) return full;
  }
  const missingNote = buildMessageText("", [], missing).slice(0, 1000).trimEnd();
  let remaining = ROUTED_FILE_CHARS - (missingNote.length ? missingNote.length + 2 : 0);
  const terms = queryTerms(inherited.length ? `${previous}\n${text}` : text);
  const blocks = [];
  for (const [i, { file, hits }] of available.entries()) {
    const budget = Math.floor(remaining / (available.length - i));
    if (budget <= file.name.length + 90) continue;
    const body = compactFile(file, hits, terms, budget - file.name.length - 20);
    let block = fileBlock(file.name, body);
    if (block.length + 2 > budget) block = fileBlock(file.name, body.slice(0, Math.floor((budget - file.name.length - 20) / 3)));
    blocks.push(block);
    remaining -= block.length + 2;
  }
  if (missingNote) blocks.push(missingNote);
  return blocks.length ? [...blocks, text].join("\n\n") : text;
}
