// ReactMarkdown has already separated code, links and prose into distinct nodes.
export function inlineCitations(sources = []) {
  function visit(node) {
    if (!node.children || ["pre", "code", "a", "math", "sup"].includes(node.tagName)) return;
    node.children = node.children.flatMap(child => {
      if (child.type !== "text") {
        visit(child);
        return child;
      }
      const parts = [];
      let start = 0;
      for (const match of child.value.matchAll(/\^([1-9]\d*(?:\s*[,-]\s*[1-9]\d*)*)\^(?![\p{L}\p{N}_({])/gu)) {
        const numbers = [];
        for (const part of match[1].split(",")) {
          const [first, last = first] = part.split("-").map(Number);
          if (part.split("-").length > 2 || !Number.isSafeInteger(first) || last < first || last > sources.length ||
              last - first >= 12 || numbers.length + last - first >= 12) {
            numbers.length = 0;
            break;
          }
          for (let i = first; i <= last; i++) numbers.push(i);
        }
        if (!numbers.length || !numbers.every(i => /^https?:\/\//i.test(sources[i - 1]) && URL.canParse(sources[i - 1]))) continue;
        if (match.index > start) parts.push({ type: "text", value: child.value.slice(start, match.index) });
        for (const number of numbers) {
          parts.push({
            type: "element", tagName: "sup", properties: { className: ["citation"] },
            children: [{
              type: "element", tagName: "a", properties: { href: sources[number - 1] },
              children: [{ type: "text", value: "[" + number + "]" }],
            }],
          });
        }
        start = match.index + match[0].length;
      }
      if (!start) return child;
      if (start < child.value.length) parts.push({ type: "text", value: child.value.slice(start) });
      return parts;
    });
  }
  return visit;
}
