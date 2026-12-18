import { useState } from "react";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [status, setStatus] = useState("");
  return <button type="button" className="btn btn-ghost tiny" aria-live="polite" onClick={async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied");
    } catch {
      setStatus("Could not copy. Select the text and try again.");
    }
    window.setTimeout(() => setStatus(""), 1600);
  }}>{status || label}</button>;
}
