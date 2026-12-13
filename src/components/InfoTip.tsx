import { useId, useRef } from "react";

export function InfoTip({ label, text }: { label: string; text: string }) {
  const id = useId();
  const tip = useRef<HTMLSpanElement>(null);

  function show(button: HTMLButtonElement) {
    const panel = tip.current;
    if (!panel || document.querySelector('[role="dialog"]:popover-open')) return;
    panel.showPopover();
    const box = button.getBoundingClientRect();
    const bounds = (button.closest("main") ?? document.documentElement).getBoundingClientRect();
    const center = box.left + (box.width - panel.offsetWidth) / 2;
    const rightLimit = bounds.right - panel.offsetWidth - 12;
    const above = box.top > window.innerHeight / 2;
    panel.style.left = Math.max(bounds.left + 12, Math.min(center, rightLimit)) + "px";
    panel.style.top = (above ? box.top - panel.offsetHeight - 6 : box.bottom + 6) + "px";
  }

  return (
    <button
      type="button"
      className="info-tip"
      aria-label={`About ${label}`}
      aria-describedby={id}
      onFocus={(e) => show(e.currentTarget)}
      onClick={(e) => show(e.currentTarget)}
      onPointerEnter={(e) => e.pointerType === "mouse" && show(e.currentTarget)}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" && !e.currentTarget.matches(":focus-visible")) {
          tip.current?.hidePopover();
        }
      }}
      onBlur={() => tip.current?.hidePopover()}
    >
      <span aria-hidden="true">i</span>
      <span role="tooltip" id={id} ref={tip} popover="auto">{text}</span>
    </button>
  );
}
