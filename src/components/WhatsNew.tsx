import { useRef, useState } from "react";
import { repo } from "../config/mode";
import { openPopup, Popup } from "./Popup";

// Only tracks whether the visitor has opened this panel once, so the
// notification dot can clear itself. No chat content or key data.
const SEEN_KEY = "vesta-whats-new-seen-v1";

function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === "true";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "true");
  } catch { /* The dot still clears for this visit without storage. */ }
}

const items = [
  { title: "Auto prefers uncensored models", text: "New chats start with Uncensored only on. Auto stays on Venice's uncensored and abliterated models unless you turn that off. Private only still limits Auto to the Private hosting tier." },
  { title: "Refusal fallback", text: "If Auto gets a content refusal, Vesta retries once on another suitable uncensored model and saves the combined estimated cost of both attempts on the reply." },
  { title: "Smarter file context", text: "Vesta reads CSV and other documents on your device in a local worker. Each turn sends only the file text that fits the question, including matching rows from large tables." },
  { title: "Live input cost", text: "While you type, Vesta shows an estimated USD input cost for the prompt that will actually be sent. The price ceiling uses that same estimate." },
  { title: "Cost on each reply", text: "Each new assistant reply shows its estimated USD cost on the bubble. Older saved replies without a recorded cost stay unmarked." },
];

export function WhatsNew() {
  const [seen, setSeen] = useState(readSeen);
  const panel = useRef<HTMLDialogElement>(null);

  function open(event: React.MouseEvent<HTMLButtonElement>) {
    openPopup(panel.current, event.currentTarget);
    if (!seen) {
      setSeen(true);
      markSeen();
    }
  }

  return (
    <>
      <button className="btn btn-ghost header-action whats-new-trigger" type="button"
        onClick={open} aria-label="What's new" aria-haspopup="dialog" aria-controls="whats-new">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.9 5.9l2.5 2.5M15.6 15.6l2.5 2.5M18.1 5.9l-2.5 2.5M8.4 15.6l-2.5 2.5" />
        </svg>
        <span>What's new</span>
        {!seen && <span className="whats-new-dot" aria-hidden="true" />}
      </button>
      <Popup id="whats-new" panel={panel} className="trust whats-new-panel" label="What's new in Vesta v1.3.0">
        <h2>What's new in Vesta v1.3.0</h2>
        <p className="whats-new-subtitle">Updated December 19, 2026</p>
        <ol className="whats-new-list">
          {items.map((item) => (
            <li key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
        <p className="whats-new-footer">Vesta is an independent project and is not made by or affiliated with Venice.ai.</p>
        <div className="key-actions">
          <button type="button" className="btn btn-primary" data-popup-focus onClick={() => panel.current?.close()}>Got it</button>
          <a className="btn btn-ghost" href={repo} target="_blank" rel="noopener noreferrer">See the code on GitHub</a>
        </div>
      </Popup>
    </>
  );
}
