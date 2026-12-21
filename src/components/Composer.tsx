import { ModelSelect } from "./ModelSelect";
import { AdvancedDrawer } from "./AdvancedDrawer";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import type { AutoIntent, PriceCeilingSettings, VeniceModel, WebMode } from "../types";
import { InfoTip } from "./InfoTip";
import { AttachmentChips } from "./AttachmentChips";
import {
  ACCEPT, MAX_FILES, MAX_IMAGES, MAX_FILE_BYTES, TEXT_EXTENSIONS, defaultPrompt, fileKind,
  readAttachment, unsupportedMessage,
} from "../lib/attachments.js";
import type { AttachedFile } from "../lib/attachments.js";
import { sendShortcut, shouldSend } from "../lib/enterKey.js";
import { extractPdf } from "../lib/pdfLoader";
import { analyzeAttachment } from "../lib/fileContext";
import { trackFiles, trackToggle } from "../lib/analytics";

const touchScreen = () => matchMedia("(pointer: coarse)").matches;
const appleKeys = () => /Mac|iPhone|iPad/i.test(navigator.platform);

export function Composer({
  chatId,
  models, modelId, onModel,
  disabled,
  streaming,
  supportsVision,
  images,
  onImagesChange,
  files,
  onFilesChange,
  onFilesAdded,
  enterSends,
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
  chatId: string | null;
  models: VeniceModel[]; modelId: string; onModel: (id: string) => void;
  disabled?: boolean;
  streaming: boolean;
  supportsVision: boolean;
  images: string[];
  onImagesChange: (images: string[]) => void;
  files: AttachedFile[];
  onFilesChange: (files: AttachedFile[]) => void;
  onFilesAdded: (files: AttachedFile[]) => string[];
  enterSends: boolean;
  isAuto: boolean;
  autoIntent: AutoIntent;
  onAutoIntent: (intent: AutoIntent) => void;
  priceCeiling: PriceCeilingSettings;
  onPriceCeiling: (settings: PriceCeilingSettings) => void;
  text: string;
  onText: (value: string) => void;
  onSend: (text: string, images: string[], files: AttachedFile[], opener: HTMLElement) => boolean;
  onStop: () => void;
  tokenText?: string;
  tokenWarn?: boolean;
  temperature: number;
  maxTokens: number | null;
  onTemperature: (value: number) => void;
  onMaxTokens: (value: number | null) => void;
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedButton = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Mirrors the images prop for use inside FileReader callbacks, so two or
  // more images chosen at once (or two quick attach actions) merge
  // correctly instead of racing against each other.
  const imagesRef = useRef(images);
  const [imagesReading, setImagesReading] = useState(0);
  const [documentsReading, setDocumentsReading] = useState<Record<string, number>>({});
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const currentChat = useRef(chatId);
  currentChat.current = chatId;
  const reading = imagesReading + (documentsReading[chatId ?? ""] ?? 0);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => setProblems([]), [chatId]);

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

  function readImages(list: File[]) {
    trackFiles(list.map(file => file.name || "image.png"));
    list.forEach((file) => {
      const reader = new FileReader();
      setImagesReading(n => n + 1);
      reader.onloadend = () => setImagesReading(n => n - 1);
      reader.onerror = () => setProblems(prev => [...prev, "Could not read " + file.name + "."]);
      reader.onload = () => {
        if (typeof reader.result === "string") {
          const next = [...imagesRef.current, reader.result as string].slice(0, MAX_IMAGES);
          imagesRef.current = next;
          onImagesChange(next);
        }
      };
      reader.readAsDataURL(file);
    });
  }

  // Sorts picked, dropped or pasted files into images and documents. Documents
  // are read on this device, so nothing is uploaded anywhere here.
  async function addFiles(picked: FileList | File[]) {
    const errors: string[] = [];
    const images: File[] = [];
    const documents: File[] = [];
    for (const file of Array.from(picked)) {
      const kind = fileKind(file.name, file.type);
      if (kind === "image" && file.size > MAX_FILE_BYTES) errors.push(file.name + " is too large. Images can be up to 10 MB.");
      else if (kind === "image") images.push(file);
      else if (kind) documents.push(file);
      else errors.push(unsupportedMessage(file.name));
    }
    if (images.length) {
      const room = MAX_IMAGES - imagesRef.current.length;
      if (!supportsVision) errors.push("This model cannot read images. Choose Auto or a model that can, then attach the image again.");
      else if (room <= 0 || images.length > room) {
        errors.push(`You can attach up to ${MAX_IMAGES} images to one message.`);
        readImages(images.slice(0, Math.max(0, room)));
      } else readImages(images);
    }
    if (documents.length) {
      const room = MAX_FILES - files.length;
      if (documents.length > room) {
        errors.push(`You can attach up to ${MAX_FILES} files to one message.`);
        documents.length = room;
      }
      const owner = chatId ?? "";
      const count = documents.length;
      setDocumentsReading(reading => ({ ...reading, [owner]: (reading[owner] ?? 0) + count }));
      const results = await Promise.all(documents.map(file => readAttachment(file, { extractPdf, analyze: analyzeAttachment })));
      setDocumentsReading(reading => ({ ...reading, [owner]: reading[owner] - count }));
      const added: AttachedFile[] = [];
      for (const result of results) {
        if (result.ok) added.push(result.attachment);
        else errors.push(result.error);
      }
      if (added.length) {
        errors.push(...onFilesAdded(added));
        trackFiles(added.map(file => file.name));
      }
    }
    if (currentChat.current === chatId) setProblems(errors);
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
    if (!trimmed && !images.length && !files.length) return;
    if (disabled || streaming || reading) return;
    const welcome = opener.closest(".main")?.querySelector(".empty-state");
    const start = welcome ? textareaRef.current?.parentElement?.getBoundingClientRect().top : undefined;
    if (onSend(trimmed || defaultPrompt(images.length, files.length), images, files, opener)) {
      origin.current = start;
      onImagesChange([]);
      onFilesChange([]);
      setProblems([]);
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
  const touch = touchScreen();
  const shortcut = sendShortcut(appleKeys());
  const sendHint = touch ? "" : enterSends
    ? " Press Enter to send, or Shift+Enter for a new line."
    : ` Press ${shortcut} to send. Enter adds a new line.`;
  const attachable = supportsVision ? ACCEPT : [".pdf", ...TEXT_EXTENSIONS].join(",");
  const canDrop = !disabled && !streaming;
  const pickFiles = () => fileRef.current?.click();

  return (
    <div
      className={dragging ? "composer dragging" : "composer"}
      onDragOver={(e) => {
        if (!canDrop || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        if (!canDrop || !e.dataTransfer.files.length) return;
        e.preventDefault();
        void addFiles(e.dataTransfer.files);
      }}
      onPaste={(e) => {
        if (!canDrop || !e.clipboardData.files.length || e.clipboardData.getData("text/plain")) return;
        e.preventDefault();
        void addFiles(e.clipboardData.files);
      }}
    >
      {dragging && <p className="drop-hint" aria-hidden="true">Drop files to attach them</p>}
      {tokenText && (
        <p className={`token-meter ${tokenWarn ? "warn" : ""}`} role="status">
          {tokenText}
        </p>
      )}

      {advancedOpen && <AdvancedDrawer auto={isAuto} intent={autoIntent} change={onAutoIntent}
        ceiling={priceCeiling} setCeiling={onPriceCeiling} temperature={temperature} maxTokens={maxTokens}
        onTemperature={onTemperature} onMaxTokens={onMaxTokens}
        onClose={() => {
          setAdvancedOpen(false);
          advancedButton.current?.focus({ preventScroll: true });
        }} />}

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

      <AttachmentChips files={files} onRemove={id => onFilesChange(files.filter(f => f.id !== id))} />
      {reading > 0 && <p className="attach-note" role="status">Reading {reading === 1 ? "file" : "files"} on your device</p>}
      {files.some(f => f.note) && <p className="attach-note warn" role="status">{files.find(f => f.note)?.note}</p>}
      {problems.length > 0 && <div className="attach-note error" role="alert">
        {problems.map(p => <p key={p}>{p}</p>)}
        <button type="button" className="btn btn-ghost tiny" onClick={() => setProblems([])}>Dismiss</button>
      </div>}

      <div className="composer-bar">
        <textarea
          ref={textareaRef}
          value={text}
          disabled={disabled}
          placeholder={streaming ? "Waiting for reply…" : "Message Venice…"}
          rows={1}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (shouldSend(e.nativeEvent, { enterSends, touch })) {
              e.preventDefault();
              submit(e.currentTarget);
            }
          }}
        />

        <div className="composer-actions">
          <ModelSelect models={models} value={modelId} onChange={onModel} disabled={!!disabled || streaming} />
          <div className="pill">
            <button type="button" onClick={() => {
              change({ web: nextWeb[web] });
              trackToggle("web", nextWeb[web]);
            }}>Web: {web[0].toUpperCase() + web.slice(1)}</button>
            <InfoTip label="Web" text={webTip[web]} />
          </div>
          <div className="pill">
            <button type="button" aria-pressed={autoIntent.needsCodeOrReasoning}
              onClick={() => {
                change({ needsCodeOrReasoning: !autoIntent.needsCodeOrReasoning });
                trackToggle("deep", !autoIntent.needsCodeOrReasoning);
              }}>Deep</button>
            <InfoTip label="Deep" text="Give difficult questions more thinking time. Auto will favor stronger reasoning models. Replies may take longer and cost more." />
          </div>
          <div className="pill">
            <input type="file" ref={fileRef} accept={attachable} multiple hidden onChange={e => {
              if (e.target.files) void addFiles(e.target.files);
              e.target.value = "";
            }} />
            <button type="button" disabled={disabled || streaming} onClick={pickFiles}>Attach</button>
            <InfoTip label="Attach" text={`Attach up to ${MAX_FILES} files and ${MAX_IMAGES} images, or drop them here. Vesta reads files on your device and sends relevant excerpts with your message. Images need a model that can read them.`} />
          </div>
          <div className="pill">
            <button type="button" ref={advancedButton} aria-expanded={advancedOpen} aria-controls="advanced"
              onClick={() => setAdvancedOpen(!advancedOpen)}>Advanced</button>
            <InfoTip label="Advanced" text="Adjust privacy, spending limits and how a selected model writes its replies." />
          </div>
          <div className="submit-pair">
            <button type="button" className="icon-btn attach-files" title="Attach files" aria-label="Attach files"
              disabled={disabled || streaming} onClick={pickFiles}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>
            <InfoTip label={streaming ? "Stop" : "Send"} text={streaming
              ? "Stop the current reply. Venice may still charge for work already completed."
              : "Send your message, relevant file excerpts and attached images to Venice." + sendHint} />
            {streaming ? <button type="button" className="btn btn-danger" onClick={onStop}>Stop</button> :
              <button type="button" className="btn btn-primary"
                disabled={disabled || reading > 0 || (!text.trim() && !images.length && !files.length)}
                onClick={e => submit(e.currentTarget)}>Send</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
