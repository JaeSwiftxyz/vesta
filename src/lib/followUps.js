// Fixed, local prompts only. Reply text never becomes a command or a hidden suffix.
export function followUps(content, hasSources = false) {
  const text = content.trim();
  if (text.length < 140 || !text.includes("\n")) return [];
  if (/^\s*\|?.+\|.+\n\s*\|?\s*:?-{3,}/m.test(text) || /\b(trade-offs?|pros and cons|versus)\b/i.test(text))
    return ["Compare the trade-offs", "Which option fits my needs?", "Show a worked example"];
  if (hasSources) return ["Which claims have the strongest evidence?", "What is still uncertain?"];
  if (/^\s*\x60{3}/m.test(text)) return ["Show a test case", "What edge cases should I check?"];
  if (/^(?:#{1,4} |[-*] |\d+\. )/m.test(text) || text.length > 450)
    return ["Give me a concrete example", "What should I do first?"];
  return [];
}
