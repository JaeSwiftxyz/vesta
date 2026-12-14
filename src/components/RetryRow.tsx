import { useId, useRef, useState } from "react";
import { modelDetails } from "../lib/modelLabel";
import type { VeniceModel } from "../types";
import { InfoTip } from "./InfoTip";
import { openPopup, Popup } from "./Popup";

export function RetryRow({ models, currentModel, onRetry }: {
  models: VeniceModel[];
  currentModel?: string;
  onRetry: (modelId: string) => void;
}) {
  const id = useId();
  const picker = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const choices = models.filter((model) => model.id !== currentModel)
    .sort((a, b) => Number(!!b.uncensored) - Number(!!a.uncensored));

  const results = choices.filter((model) =>
    model.id.toLowerCase().includes(query) || model.name?.toLowerCase().includes(query)
  );

  if (!choices.length) return null;

  return (
    <div className="reply-actions">
      <button type="button" className="compare-trigger" aria-haspopup="dialog"
        onClick={(event) => {
          setOpen(true);
          openPopup(picker.current, event.currentTarget);
        }}
        aria-expanded={open} aria-controls={id}>
        Ask another model
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16">
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
            strokeLinejoin="round" fill="none" />
        </svg>
      </button>
      <InfoTip label="Ask another model" text="Send your last question to a different model to compare answers." />
      <Popup id={id} panel={picker} className="compare-picker" label="Choose another model"
        onClose={() => {
          setOpen(false);
          setSearch("");
        }}>
        <input className="search-input" placeholder="Search models" aria-label="Search models" data-popup-focus
          value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="compare-results" key={query}>
          {!results.length && <p role="status">No models match</p>}
          {results.map((model) => (
            <button key={model.id} type="button" onClick={() => {
              picker.current?.close();
              onRetry(model.id);
            }}>
              {model.id}
              <span>{modelDetails(model)}</span>
            </button>
          ))}
        </div>
      </Popup>
    </div>
  );
}
