import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { PromptPreset } from "../types";
import { SystemPrompt } from "./SystemPrompt";
import { openPopup, Popup } from "./Popup";

export function PresetBar({
  trigger, presets, selected, edited, prompt, disabled, onChange, onSave, onDelete, onClose,
}: {
  trigger: RefObject<HTMLButtonElement | null>;
  presets: PromptPreset[];
  selected?: PromptPreset;
  edited: boolean;
  prompt: string;
  disabled: boolean;
  onChange: (prompt: string, presetId: string | null) => void;
  onSave: (name: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const panel = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const enabled = Boolean(prompt.trim());

  useLayoutEffect(() => {
    openPopup(panel.current, trigger.current ?? undefined);
  }, [trigger]);

  return (
    <Popup id="instructions" className="instructions-popup" panel={panel} label="Instructions for this chat" onClose={onClose}>
      <header className="instruction-heading">
        <div>
          <h2 id="instruction-title">Instructions for this chat</h2>
          <p>The model follows these for every message in this chat.</p>
        </div>
      </header>
      <div className="preset-row">
        <div className="preset-selection">
          <select className="model-select" aria-label="Preset" data-popup-focus
            disabled={disabled || !presets.length} value={selected?.id ?? ""}
            onChange={(event) => {
              const next = presets.find((item) => item.id === event.target.value);
              onChange(next?.prompt ?? prompt, next?.id ?? null);
            }}>
            <option value="">No preset</option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}{edited && preset.id === selected?.id ? " (edited)" : ""}
              </option>
            ))}
          </select>
          {selected && edited && (
            <button type="button" className="btn btn-ghost" disabled={disabled}
              onClick={() => onSave(selected.name)}>Update preset</button>
          )}
          {selected && (
            <button type="button" className="btn delete-preset" disabled={disabled}
              onClick={(event) => openPopup(confirm.current, event.currentTarget)}>Delete preset</button>
          )}
        </div>
        <div className="preset-save">
          <input className="text-input" value={name} disabled={disabled}
            placeholder="Name this preset" aria-label="Name this preset"
            onChange={(event) => setName(event.target.value)} />
          <button type="button" className="btn btn-ghost" disabled={disabled || !enabled || !name.trim()}
            onClick={() => {
              onSave(name.trim());
              setName("");
            }}>Save as preset</button>
        </div>
      </div>
      <div className="instruction-status">
        <span role="status">
          {!enabled ? "Off. No instructions for this chat." :
            selected && !edited ? `On. Using ${selected.name}.` : "On. Custom instructions."}
        </span>
        {enabled && (
          <button type="button" disabled={disabled} onClick={() => onChange("", null)}>Turn off</button>
        )}
      </div>
      <SystemPrompt value={prompt} disabled={disabled}
        onChange={(text) => onChange(text, text.trim() ? selected?.id ?? null : null)} />
      <button className="btn btn-primary instruction-done" type="button" onClick={() => panel.current?.close()}>Done</button>
      <Popup panel={confirm} className="preset-confirm" label={`Delete preset ${selected?.name}?`}>
        <h3 id="delete-question">Delete preset {selected?.name}?</h3>
        <form method="dialog">
          <button className="btn btn-ghost" data-popup-focus>Cancel</button>
          <button className="btn btn-danger" onClick={() => {
            if (selected) onDelete(selected.id);
            onChange(prompt, null);
          }}>Delete</button>
        </form>
      </Popup>
    </Popup>
  );
}
