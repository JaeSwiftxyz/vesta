import { useEffect, useId, useRef } from "react";

function position(panel: HTMLSpanElement, button: HTMLElement, top?: number) {
  const box = button.getBoundingClientRect();
  const bounds = (button.closest("main") ?? document.documentElement).getBoundingClientRect();
  const center = box.left + (box.width - panel.offsetWidth) / 2;
  const rightLimit = bounds.right - panel.offsetWidth - 12;
  const above = box.top > window.innerHeight / 2;
  panel.style.left = Math.max(bounds.left + 12, Math.min(center, rightLimit)) + "px";
  panel.style.top = (top ?? (above ? box.top - panel.offsetHeight - 6 : box.bottom + 6)) + "px";
}

function positionStats(group: Element) {
  const panels = group.querySelectorAll<HTMLSpanElement>('[role="tooltip"]:popover-open');
  const top = group.getBoundingClientRect().bottom + 6;
  for (const panel of panels) {
    position(panel, panel.parentElement!, top);
  }
  const [first, second] = panels;
  if (!first || !second) return;
  const left = first.getBoundingClientRect();
  const right = second.getBoundingClientRect();
  if (right.left >= left.right + 6) return;

  const bounds = (group.closest("main") ?? document.documentElement).getBoundingClientRect();
  const width = left.width + right.width + 6;
  if (width > bounds.width - 24) {
    second.style.top = left.bottom + 6 + "px";
    return;
  }
  const center = (left.left + right.right) / 2;
  const start = Math.max(bounds.left + 12, Math.min(center - width / 2, bounds.right - width - 12));
  first.style.left = start + "px";
  second.style.left = start + left.width + 6 + "px";
}

export function InfoTip({ label, text, stat = false }: { label: string; text: string; stat?: boolean }) {
  const id = useId();
  const tip = useRef<HTMLSpanElement>(null);
  const pinned = useRef(false);

  useEffect(() => {
    if (!stat) return;
    const panel = tip.current!;
    const group = panel.closest(".topbar-stats")!;
    const move = () => positionStats(group);
    const dismiss = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
      } else if (event.target instanceof Element && event.target.closest(".stat-heading .info-tip")) {
        return;
      }
      pinned.current = false;
      panel.hidePopover();
      move();
    };
    window.addEventListener("resize", move);
    window.addEventListener("scroll", move, true);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("resize", move);
      window.removeEventListener("scroll", move, true);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [stat]);

  function show(button: HTMLButtonElement) {
    const panel = tip.current;
    if (!panel || document.querySelector('[role="dialog"]:popover-open, dialog:modal')) return;
    panel.showPopover();
    if (stat) positionStats(button.closest(".topbar-stats")!);
    else position(panel, button);
  }

  function hide(button: HTMLButtonElement) {
    tip.current?.hidePopover();
    if (stat) positionStats(button.closest(".topbar-stats")!);
  }

  return (
    <button
      type="button"
      className="info-tip"
      aria-label={`About ${label}`}
      aria-describedby={id}
      onFocus={(e) => show(e.currentTarget)}
      onClick={(e) => {
        if (stat) {
          pinned.current = !pinned.current;
          if (!pinned.current) {
            hide(e.currentTarget);
            return;
          }
        }
        show(e.currentTarget);
      }}
      onPointerEnter={(e) => e.pointerType === "mouse" && show(e.currentTarget)}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" && !pinned.current && !e.currentTarget.matches(":focus-visible")) {
          hide(e.currentTarget);
        }
      }}
      onBlur={(e) => { if (!pinned.current) hide(e.currentTarget); }}
    >
      <span aria-hidden="true">i</span>
      <span role="tooltip" id={id} ref={tip} popover={stat ? "manual" : "auto"}>{text}</span>
    </button>
  );
}
