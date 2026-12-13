import { useLayoutEffect, useId, useRef, useState } from "react";
import { modelDetails } from "../lib/modelLabel";
import type { VeniceModel } from "../types";
import { InfoTip } from "./InfoTip";

export function RetryRow({ models, currentModel, onRetry }: {
  models: VeniceModel[];
  currentModel?: string;
  onRetry: (modelId: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const choices = models.filter((model) => model.id !== currentModel)
    .sort((a, b) => Number(!!b.uncensored) - Number(!!a.uncensored));

  const results = choices.filter((model) =>
    model.id.toLowerCase().includes(query) || model.name?.toLowerCase().includes(query)
  );

  useLayoutEffect(() => {
    const panel = picker.current;
    const button = trigger.current;
    const chat = button?.closest(".messages");
    if (!open || !panel || !button || !chat) return;

    const position = () => {
      const bounds = chat.getBoundingClientRect();
      const anchor = button.getBoundingClientRect();
      if (anchor.top >= bounds.bottom || anchor.bottom <= bounds.top) {
        panel.hidePopover();
        return;
      }
      const above = anchor.top - bounds.top - 12;
      const below = bounds.bottom - anchor.bottom - 12;
      panel.style.maxHeight = Math.min(320, Math.max(above, below)) + "px";
      panel.style.left = anchor.left + "px";
      panel.style.top = (above >= below ? anchor.top - panel.offsetHeight - 4 : anchor.bottom + 4) + "px";
    };

    position();
    panel.querySelector("input")?.focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(chat);
    observer.observe(panel);
    chat.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      chat.removeEventListener("scroll", position);
    };
  }, [open]);

  if (!choices.length) return null;

  return (
    <div className="reply-actions">
      <button type="button" className="compare-trigger" ref={trigger}
        popoverTarget={id} aria-expanded={open} aria-controls={id}>
        Ask another model
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16">
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
            strokeLinejoin="round" fill="none" />
        </svg>
      </button>
      <InfoTip label="Ask another model" text="Send your last question to a different model to compare answers." />
      <div id={id} ref={picker} className="compare-picker" popover="auto"
        role="group" aria-label="Choose another model"
        onToggle={(event) => {
          setOpen(event.newState === "open");
          if (event.newState === "closed") setSearch("");
        }}
        onBlur={(event) => {
          if (event.relatedTarget && event.relatedTarget !== trigger.current &&
            !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.hidePopover();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            if (search) {
              setSearch("");
              event.currentTarget.querySelector("input")?.focus();
              return;
            }
            event.currentTarget.hidePopover();
            trigger.current?.focus();
          }
        }}>
        <input className="search-input" placeholder="Search models" aria-label="Search models"
          value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="compare-results" key={query}>
          {!results.length && <p role="status">No models match</p>}
          {results.map((model) => (
            <button key={model.id} type="button" onClick={() => {
              picker.current?.hidePopover();
              onRetry(model.id);
            }}>
              {model.id}
              <span>{modelDetails(model)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
