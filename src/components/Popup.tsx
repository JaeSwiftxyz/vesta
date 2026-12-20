import { useEffect, useRef, type ReactNode, type RefObject } from "react";

const openers = new WeakMap<HTMLDialogElement, { opener: HTMLElement; previous: Element | null }>();

export function openPopup(dialog: HTMLDialogElement | null, trigger?: HTMLElement) {
  if (!dialog || dialog.open) return;
  const previous = document.activeElement;
  const opener = trigger ?? previous;
  if (opener instanceof HTMLElement) openers.set(dialog, { opener, previous });
  dialog.showModal();
  dialog.querySelector<HTMLElement>("[data-popup-focus]")?.focus({ preventScroll: true });
}

export function Popup({ panel, id, label, className = "", onDismiss, onClose, children }: {
  panel: RefObject<HTMLDialogElement | null>;
  id?: string;
  label: string;
  className?: string;
  onDismiss?: () => void;
  onClose?: () => void;
  children: ReactNode;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const backdropPressed = useRef(false);

  function updateHint() {
    const viewport = scroll.current;
    if (!viewport) return;
    const overflow = viewport.scrollHeight - viewport.clientHeight;
    const remaining = overflow - viewport.scrollTop;
    viewport.toggleAttribute("data-scroll-more", viewport.clientHeight > 0 && remaining > Math.min(20, overflow / 2));
  }

  useEffect(() => {
    const observer = new ResizeObserver(updateHint);
    observer.observe(scroll.current!);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <dialog id={id} ref={panel} className={`popup ${className}`} aria-label={label}
      onToggle={(event) => {
        if (event.target !== event.currentTarget || event.newState !== "open") return;
        scroll.current!.scrollTop = 0;
        updateHint();
      }}
      onPointerDown={(event) => {
        backdropPressed.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && backdropPressed.current) event.currentTarget.close();
        backdropPressed.current = false;
      }}
      onClose={(event) => {
        const dialog = event.currentTarget;
        if (event.target !== dialog || dialog.open) return;
        onClose?.();
        const saved = openers.get(dialog);
        openers.delete(dialog);
        // Chrome fires close on the next animation frame, so focus may already
        // have moved on, for example into the message box. Leave it there.
        const focused = document.activeElement;
        if (saved && (!focused || focused === document.body || focused === saved.previous)) {
          saved.opener.focus({ preventScroll: true });
        }
      }}
    >
      <div className="popup-surface">
        <button className="icon-btn popup-close" type="button" aria-label="Close"
          onClick={() => onDismiss ? onDismiss() : panel.current?.close()}>×</button>
        <div className="popup-scroll" ref={scroll} onScroll={updateHint}>
          <div className="popup-content" ref={content}>{children}</div>
        </div>
        <div className="popup-scroll-hint" aria-hidden="true">
          <span>Scroll for more</span><span className="popup-scroll-arrow">↓</span>
        </div>
      </div>
    </dialog>
  );
}
