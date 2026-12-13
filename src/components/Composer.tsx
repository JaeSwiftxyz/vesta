import { useEffect, useRef, useState } from "react";

export function Composer({
  disabled,
  streaming,
  supportsVision,
  onSend,
  onStop,
}: {
  disabled?: boolean;
  streaming: boolean;
  supportsVision: boolean;
  onSend: (text: string, images: string[]) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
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

  function submit() {
    const trimmed = text.trim();
    if (!trimmed && !images.length) return;
    if (disabled || streaming) return;
    onSend(trimmed || "What do you see in this image?", images);
    setText("");
    setImages([]);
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
      {supportsVision && images.length > 0 && (
        <div className="composer-previews">
          {images.map((src, i) => (
            <div key={i} className="preview">
              <img src={src} alt={`Upload ${i + 1}`} />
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
            <button
              type="button"
              className="btn btn-ghost"
              disabled={disabled || streaming}
              onClick={() => fileRef.current?.click()}
              title="Attach image"
            >
              Image
            </button>
          </>
        )}

        <textarea
          ref={textareaRef}
          value={text}
          disabled={disabled}
          placeholder={streaming ? "Waiting for reply…" : "Message Venice…"}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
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
            onClick={submit}
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
