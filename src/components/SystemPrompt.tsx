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
      <span className="prompt-label">Instructions (optional)</span>
      <textarea
        value={value}
        disabled={disabled}
        rows={2}
        placeholder="Example: Explain every term in plain English."
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
