export function SystemPrompt({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="system-prompt">
      <span className="field-label">System prompt (optional)</span>
      <textarea
        value={value}
        disabled={disabled}
        rows={2}
        placeholder="Standing instructions the AI follows for this whole chat"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
