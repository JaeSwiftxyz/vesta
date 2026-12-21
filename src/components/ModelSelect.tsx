import { useRef, useState } from "react";
import { AUTO_MODEL_ID, isAutoSentinelSafe } from "../lib/autoRouter";
import { modelDetails } from "../lib/modelLabel";
import type { VeniceModel } from "../types";
import { InfoTip } from "./InfoTip";
import { modelLabel, track } from "../lib/analytics";

const filters = ["All", "Private", "Uncensored", "Vision"];

export function ModelSelect({ models, value, onChange, disabled }: {
  models: VeniceModel[];
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
}) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const auto = value === AUTO_MODEL_ID && isAutoSentinelSafe(models);
  const label = auto ? "Auto" : models.find(m => m.id === value)?.name || value;
  const results = models.filter(m => {
    if (filter === "Private" && m.privacy !== "private") return false;
    if (filter === "Uncensored" && !m.uncensored) return false;
    if (filter === "Vision" && !m.supportsVision) return false;
    return (m.name + " " + m.id).toLowerCase().includes(search.trim().toLowerCase());
  });

  function close() {
    panel.current?.hidePopover();
    trigger.current?.focus();
  }

  function select(id: string) {
    close();
    onChange(id);
    track("model_pick", { where: "chat", model: id === AUTO_MODEL_ID ? "auto" : modelLabel(id, models) });
  }

  return <div className="pill model-pill">
    <button type="button" ref={trigger} disabled={disabled || !models.length} title={label}
      aria-haspopup="dialog" aria-expanded={open} popoverTarget="model-picker">
      <span>{label}</span><span aria-hidden="true">⌄</span>
    </button>
    <InfoTip label={auto ? "Auto" : "Model"} text={auto
      ? "Vesta chooses a model for your message based on what you need, how well the model fits and what it costs. Auto can use Private and Anonymized models."
      : "You chose this model. Open the model picker to choose another one or switch back to Auto."} />
    <div ref={panel} id="model-picker" popover="auto" role="dialog" aria-label="Choose a model"
      onToggle={event => {
        const visible = event.newState === "open";
        setOpen(visible);
        if (visible) panel.current?.querySelector("input")?.focus({ preventScroll: true });
        else { setSearch(""); setFilter("All"); }
      }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
        if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(".model-row"));
        const index = rows.indexOf(document.activeElement as HTMLButtonElement);
        rows[(index + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
      }}>
      <div className="picker-heading">
        <strong>Choose a model</strong>
        <button type="button" className="icon-btn panel-close" aria-label="Close panel" onClick={close}>×</button>
      </div>
      {isAutoSentinelSafe(models) && <button className="model-row" aria-pressed={auto} onClick={() => select(AUTO_MODEL_ID)}>
        Auto<small>Choose the best fit for this message</small>
      </button>}
      <div className="filters">{filters.map(name =>
        <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}</button>)}</div>
      <input className="search-input" type="search" aria-label="Search models" placeholder="Search models"
        value={search} onChange={e => setSearch(e.target.value)} />
      <strong>More models</strong>
      <small>Prices in US dollars per 1 million tokens</small>
      <div className="model-results" key={filter + search}>
        {!results.length && <p>No models match your search.</p>}
        {results.map(m => <button key={m.id} className="model-row" aria-pressed={m.id === value} onClick={() => select(m.id)}>
          <span className="privacy">{m.privacy === "private" ? "Private" : m.privacy === "anonymized" ? "Anonymized" : "Privacy unknown"}</span>
          {m.name || m.id}{m.name && m.name.toLowerCase() !== m.id.toLowerCase() && <small>{m.id}</small>}
          <small>{modelDetails(m)}</small>
        </button>)}
      </div>
    </div>
  </div>;
}
