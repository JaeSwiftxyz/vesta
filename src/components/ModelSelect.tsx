import { AUTO_MODEL_ID, isAutoSentinelSafe } from "../lib/autoRouter";
import { modelOptionLabel } from "../lib/modelLabel";
import type { VeniceModel } from "../types";
import { InfoTip } from "./InfoTip";

export function ModelSelect({
  models,
  value,
  onChange,
  disabled,
  needsKey,
}: {
  models: VeniceModel[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  needsKey: boolean;
}) {
  const pinned = models.filter((model) => model.uncensored);
  const rest = models.filter((model) => !model.uncensored);
  const current = models.find((model) => model.id === value);
  const autoAvailable = models.length > 0 && isAutoSentinelSafe(models);
  const autoSelected = value === AUTO_MODEL_ID;

  return (
    <label className="field-inline">
      <span className="field-label">Model</span>
      <select
        className={`model-select${needsKey ? " needs-key" : ""}`}
        aria-label="Model"
        value={value}
        title={needsKey ? undefined : autoSelected ? "Auto picks the best model for you" : current ? modelOptionLabel(current) : value}
        disabled={disabled || !models.length}
        onChange={(e) => onChange(e.target.value)}
      >
        {!models.length && <option value={value || ""}>{needsKey ? "Connect your key to see this" : "Loading models…"}</option>}
        {models.length > 0 && value && value !== AUTO_MODEL_ID && !current && <option value={value}>{value}</option>}
        {autoAvailable && <option value={AUTO_MODEL_ID}>Auto (picks the best model for you)</option>}
        <ModelGroup label="Uncensored" models={pinned} />
        <ModelGroup label="Other models" models={rest} />
      </select>
      {autoSelected && (
        <InfoTip
          label="Auto"
          text="Auto picks a Venice private-tier model based on your request. You can still pick a specific model instead."
        />
      )}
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
