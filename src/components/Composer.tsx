import { useEffect, useRef, useState } from "react";
import { InfoTip } from "./InfoTip";

export function Composer({
  disabled,
  streaming,
  supportsVision,
  text,
  onText,
  onSend,
  onStop,
  tokenText,
  tokenWarn,
  temperature,
  maxTokens,
  onTemperature,
  onMaxTokens,
}: {
  disabled?: boolean;
  streaming: boolean;
  supportsVision: boolean;
  text: string;
  onText: (value: string) => void;
  onSend: (text: string, images: string[], opener: HTMLElement) => boolean;
  onStop: () => void;
  tokenText?: string;
  tokenWarn?: boolean;
  temperature: number;
  maxTokens: number | null;
  onTemperature: (value: number) => void;
  onMaxTokens: (value: number | null) => void;
}) {
  const [images, setImages] = useState<string[]>([]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!supportsVision) setImages([]);
  }, [supportsVision]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  function readFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    list.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setImages((prev) => [...prev, reader.result as string].slice(0, 4));
        }
      };
      reader.readAsDataURL(file);
    });
  }

  function submit(opener: HTMLElement) {
    const trimmed = text.trim();
    if (!trimmed && !images.length) return;
    if (disabled || streaming) return;
    if (onSend(trimmed || "What do you see in this image?", images, opener)) setImages([]);
  }

  return (
    <div
      className="composer"
      onPaste={(e) => {
        if (!supportsVision) return;
        const items = Array.from(e.clipboardData.items);
        const imageFiles = items
          .filter((i) => i.type.startsWith("image/"))
          .map((i) => i.getAsFile())
          .filter(Boolean) as File[];
        if (imageFiles.length) {
          e.preventDefault();
          readFiles(imageFiles);
        }
      }}
    >
      {tokenText && (
        <p className={`token-meter ${tokenWarn ? "warn" : ""}`} role="status">
          {tokenText}
        </p>
      )}

      <div className="advanced">
        <button
          type="button"
          className={`btn btn-ghost tiny ${advancedOpen ? "active" : ""}`}
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((open) => !open)}
        >
          Advanced
        </button>
        {advancedOpen && (
          <div className="advanced-panel">
            <label className="slider-row">
              <span className="field-label">Temperature</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={temperature}
                aria-label="Temperature"
                onChange={(e) => onTemperature(Number(e.target.value))}
              />
              <span className="cost-value">{temperature.toFixed(1)}</span>
            </label>
            <label className="slider-row">
              <span className="field-label">Max tokens</span>
              <input
                className="text-input narrow"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                placeholder="Model default"
                aria-label="Max tokens"
                value={maxTokens ?? ""}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (!raw) {
                    onMaxTokens(null);
                    return;
                  }
                  const next = Number(raw);
                  if (Number.isInteger(next) && next > 0) onMaxTokens(next);
                }}
              />
            </label>
          </div>
        )}
      </div>

      {supportsVision && images.length > 0 && (
        <div className="composer-previews">
          {images.map((src, i) => (
            <div key={i} className="preview">
              <img src={src} alt={`Upload ${i + 1}`} width="96" height="96" decoding="async" />
              <button
                type="button"
                className="icon-btn"
                aria-label="Remove image"
                onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="composer-bar">
        {supportsVision && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) readFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="action-pair">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={disabled || streaming}
                onClick={() => fileRef.current?.click()}
              >
                Image
              </button>
              <InfoTip label="Image" text="Attach up to 4 images. Only works with vision models." />
            </div>
          </>
        )}

        <textarea
          ref={textareaRef}
          value={text}
          disabled={disabled}
          placeholder={streaming ? "Waiting for reply…" : "Message Venice…"}
          rows={1}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit(e.currentTarget);
            }
          }}
        />

        {streaming ? (
          <button type="button" className="btn btn-danger" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled || (!text.trim() && !images.length)}
            onClick={(event) => submit(event.currentTarget)}
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
