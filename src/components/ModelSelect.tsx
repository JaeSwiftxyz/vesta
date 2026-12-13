import type { VeniceModel } from "../types";

export function ModelSelect({
  models,
  value,
  onChange,
  disabled,
}: {
  models: VeniceModel[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="field-inline">
      <span className="field-label">Model</span>
      <select
        className="model-select"
        value={value}
        disabled={disabled || !models.length}
        onChange={(e) => onChange(e.target.value)}
      >
        {!models.length && <option value="">Loading models…</option>}
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id}
            {m.supportsVision ? " · vision" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
