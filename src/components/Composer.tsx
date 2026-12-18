import { ModelSelect } from "./ModelSelect";
import { AdvancedDrawer } from "./AdvancedDrawer";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import type { AutoIntent, PriceCeilingSettings, VeniceModel, WebMode } from "../types";
import { InfoTip } from "./InfoTip";

export function Composer({
  models, modelId, onModel,
  disabled,
  streaming,
  supportsVision,
  images,
  onImagesChange,
  isAuto,
  autoIntent,
  onAutoIntent,
  priceCeiling,
  onPriceCeiling,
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
  models: VeniceModel[]; modelId: string; onModel: (id: string) => void;
  disabled?: boolean;
  streaming: boolean;
  supportsVision: boolean;
  images: string[];
  onImagesChange: (images: string[]) => void;
  isAuto: boolean;
  autoIntent: AutoIntent;
  onAutoIntent: (intent: AutoIntent) => void;
  priceCeiling: PriceCeilingSettings;
  onPriceCeiling: (settings: PriceCeilingSettings) => void;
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Mirrors the images prop for use inside FileReader callbacks, so two or
  // more images chosen at once (or two quick attach actions) merge
  // correctly instead of racing against each other.
  const imagesRef = useRef(images);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  // Clears attachments when the active model (or Auto) stops supporting
  // vision, matching the existing behavior this replaces. Deliberately
  // keyed only on supportsVision so a user's own image removal is not
  // immediately re-triggered by this effect.
  useEffect(() => {
    if (!supportsVision && images.length) onImagesChange([]);
  }, [supportsVision]);

  useLayoutEffect(() => {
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
          const next = [...imagesRef.current, reader.result as string].slice(0, 4);
          imagesRef.current = next;
          onImagesChange(next);
        }
      };
      reader.readAsDataURL(file);
    });
  }

  const origin = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const bar = textareaRef.current?.parentElement;
    const from = origin.current;
    origin.current = undefined;
    if (bar && from != null && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const offset = from - bar.getBoundingClientRect().top;
      if (offset < -1) bar.animate([{ transform: "translateY(" + offset + "px)" }, { transform: "none" }],
        { duration: 300, easing: "cubic-bezier(.22,.75,.25,1)" });
    }
  }, [streaming]);

  function submit(opener: HTMLElement) {
    const trimmed = text.trim();
    if (!trimmed && !images.length) return;
    if (disabled || streaming) return;
    const welcome = opener.closest(".main")?.querySelector(".empty-state");
    const start = welcome ? textareaRef.current?.parentElement?.getBoundingClientRect().top : undefined;
    if (onSend(trimmed || "What do you see in this image?", images, opener)) {
      origin.current = start;
      onImagesChange([]);
    }
  }

  const web = autoIntent.web ?? "auto";
  const nextWeb: Record<WebMode, WebMode> = { auto: "on", on: "off", off: "auto" };
  const webTip = {
    auto: "Venice searches the web only when your question needs current information. Each search costs about $0.01 on top of normal message costs.",
    on: "Ask Venice to search the web for this message. Each search costs about $0.01 on top of normal message costs.",
    off: "Venice will not search the web or open links in your message.",
  };
  const change = (patch: Partial<AutoIntent>) => onAutoIntent({ ...autoIntent, ...patch });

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

      {advancedOpen && <AdvancedDrawer auto={isAuto} intent={autoIntent} change={onAutoIntent}
        ceiling={priceCeiling} setCeiling={onPriceCeiling} temperature={temperature} maxTokens={maxTokens}
        onTemperature={onTemperature} onMaxTokens={onMaxTokens} />}

      {supportsVision && images.length > 0 && (
        <div className="composer-previews">
          {images.map((src, i) => (
            <div key={i} className="preview">
              <img src={src} alt={`Upload ${i + 1}`} width="96" height="96" decoding="async" />
              <button
                type="button"
                className="icon-btn"
                aria-label="Remove image"
                onClick={() => onImagesChange(images.filter((_, idx) => idx !== i))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="composer-bar">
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

        <div className="composer-actions">
          <ModelSelect models={models} value={modelId} onChange={onModel} disabled={!!disabled || streaming} />
          <div className="pill">
            <button type="button" onClick={() => change({ web: nextWeb[web] })}>Web: {web[0].toUpperCase() + web.slice(1)}</button>
            <InfoTip label="Web" text={webTip[web]} />
          </div>
          <div className="pill">
            <button type="button" aria-pressed={autoIntent.needsCodeOrReasoning}
              onClick={() => change({ needsCodeOrReasoning: !autoIntent.needsCodeOrReasoning })}>Deep</button>
            <InfoTip label="Deep" text="Give difficult questions more thinking time. Auto will favor stronger reasoning models. Replies may take longer and cost more." />
          </div>
          {supportsVision && <div className="pill">
            <input type="file" ref={fileRef} accept="image/*" multiple hidden onChange={e => {
              if (e.target.files) readFiles(e.target.files);
              e.target.value = "";
            }} />
            <button type="button" disabled={disabled || streaming} onClick={() => fileRef.current?.click()}>Image</button>
            <InfoTip label="Image" text="Attach up to 4 images for the model to read. Auto will choose a model that can understand them." />
          </div>}
          <div className="pill">
            <button type="button" aria-expanded={advancedOpen} aria-controls="advanced"
              onClick={() => setAdvancedOpen(!advancedOpen)}>Advanced</button>
            <InfoTip label="Advanced" text="Adjust privacy, spending limits and how a selected model writes its replies." />
          </div>
          <div className="submit-pair">
            <InfoTip label={streaming ? "Stop" : "Send"} text={streaming
              ? "Stop the current reply. Venice may still charge for work already completed."
              : "Send your message and any attached images to Venice."} />
            {streaming ? <button type="button" className="btn btn-danger" onClick={onStop}>Stop</button> :
              <button type="button" className="btn btn-primary" disabled={disabled || (!text.trim() && !images.length)}
                onClick={e => submit(e.currentTarget)}>Send</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
