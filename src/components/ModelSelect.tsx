import { modelOptionLabel } from "../lib/modelLabel";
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
  const pinned = models.filter((model) => model.uncensored);
  const rest = models.filter((model) => !model.uncensored);
  const current = models.find((model) => model.id === value);

  return (
    <label className="field-inline">
      <span className="field-label">Model</span>
      <select
        className="model-select"
        value={value}
        title={current ? modelOptionLabel(current) : value}
        disabled={disabled || !models.length}
        onChange={(e) => onChange(e.target.value)}
      >
        {!models.length && <option value={value || ""}>Loading models…</option>}
        {models.length > 0 && value && !current && <option value={value}>{value}</option>}
        <ModelGroup label="Uncensored" models={pinned} />
        <ModelGroup label="Other models" models={rest} />
      </select>
    </label>
  );
}

function ModelGroup({ label, models }: { label: string; models: VeniceModel[] }) {
  if (!models.length) return null;
  return (
    <optgroup label={label}>
      {models.map((model) => (
        <option key={model.id} value={model.id}>
          {modelOptionLabel(model)}
        </option>
      ))}
    </optgroup>
  );
}
