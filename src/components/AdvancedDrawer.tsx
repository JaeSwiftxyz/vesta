import { useRef } from "react";
import { enabledLimit, limitPrompt, validLimit } from "../lib/priceCeiling.js";
import { InfoTip } from "./InfoTip";
import { trackToggle } from "../lib/analytics";
import type { AutoIntent, PriceCeilingSettings } from "../types";

const managed = "Managed automatically in Auto mode. Pick a specific model to tune this manually.";

export function AdvancedDrawer({ auto, intent, change, ceiling, setCeiling, temperature, maxTokens, onTemperature, onMaxTokens, onClose }: {
  auto: boolean; intent: AutoIntent; change: (intent: AutoIntent) => void;
  ceiling: PriceCeilingSettings; setCeiling: (value: PriceCeilingSettings) => void;
  temperature: number; maxTokens: number | null;
  onTemperature: (n: number) => void; onMaxTokens: (n: number | null) => void;
  onClose: () => void;
}) {
  const focusLimit = useRef(false);
  const invalid = !validLimit(ceiling.maxUsd);
  return <div className="advanced-panel" id="advanced"
    onKeyDown={event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    }}>
    <div className="panel-heading">
      <button type="button" className="icon-btn panel-close" aria-label="Close Advanced settings" onClick={onClose}>×</button>
    </div>
    {auto && <div className="privacy-settings">
      <div className="setting">
        <label><input type="checkbox" checked={!!intent.privateOnly}
          onChange={e => {
            change({ ...intent, privateOnly: e.target.checked });
            trackToggle("private_only", e.target.checked);
          }} /> Private only</label>
        <InfoTip label="Private only" text="Limit Auto to Venice's Private hosting tier with zero data retention. Leave off to also use Venice's anonymized models (identity stripped). Turn Web off to avoid web lookups." />
      </div>
      <div className="setting">
        <label><input type="checkbox" checked={intent.uncensoredOnly !== false}
          onChange={e => {
            change({ ...intent, uncensoredOnly: e.target.checked });
            trackToggle("uncensored_only", e.target.checked);
          }} /> Uncensored only</label>
        <InfoTip label="Uncensored only" text="Limit Auto to Venice's uncensored and abliterated models to avoid content refusals. Turn off to also allow mainstream models." />
      </div>
    </div>}
    <div className="setting">
      <label><input type="checkbox" checked={ceiling.enabled}
        onChange={e => {
          const enabled = e.target.checked;
          focusLimit.current = enabled;
          setCeiling({ enabled, maxUsd: enabled ? enabledLimit(ceiling.maxUsd) : ceiling.maxUsd });
          trackToggle("price_ceiling", enabled);
        }} /> Price ceiling</label>
      <InfoTip label="Price ceiling" text="Stop a message from sending if its estimated cost is higher than your limit. Your final Venice charge may be different." />
    </div>
    {ceiling.enabled && <div>
      <div className="setting">
        <label>Maximum cost per message
          <span>$ <input className="text-input narrow" type="number" min={0} step="any" inputMode="decimal"
            autoFocus={focusLimit.current} aria-label="Price ceiling in US dollars"
            aria-invalid={invalid} aria-describedby={invalid ? "limit-error" : undefined}
            defaultValue={ceiling.maxUsd || ""}
            onChange={e => setCeiling({ ...ceiling, maxUsd: e.target.valueAsNumber || 0 })} /></span>
        </label>
        <InfoTip label="Maximum cost per message" text="Enter the most you want one message and its reply to cost in US dollars. The estimate includes possible web search costs." />
      </div>
      {invalid && <div id="limit-error" role="alert">{limitPrompt}</div>}
    </div>}
    <div className="setting">
      <label>Temperature
        <input type="range" min={0} max={2} step={0.1} disabled={auto} aria-label="Temperature"
          value={temperature} onChange={e => onTemperature(Number(e.target.value))} />
        {auto ? "Auto" : temperature.toFixed(1)}
      </label>
      <InfoTip label="Temperature" text={auto ? managed : "Lower values give more predictable answers. Higher values allow more variety and creativity."} />
    </div>
    <div className="setting">
      <label>Max tokens
        <input className="text-input narrow" type="number" min={1} step={1} inputMode="numeric"
          placeholder={auto ? "Auto" : "Model default"} disabled={auto} aria-label="Max tokens"
          value={auto ? "" : maxTokens ?? ""} onChange={e => {
            const n = Number(e.target.value);
            if (!e.target.value) onMaxTokens(null);
            else if (Number.isInteger(n) && n > 0) onMaxTokens(n);
          }} />
      </label>
      <InfoTip label="Max tokens" text={auto ? managed : "Limit how long a reply can be. Tokens are small pieces of text. Leave this blank to use the model's default."} />
    </div>
  </div>;
}
