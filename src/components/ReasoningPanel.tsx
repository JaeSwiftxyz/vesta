import { useLayoutEffect, useRef, useState } from "react";
import type { Thought } from "../hooks/useStreamChat";

export function ReasoningPanel({ thought }: { thought: Thought }) {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const live = thought.seconds == null;
  useLayoutEffect(() => {
    const box = preview.current;
    if (live && !expanded && box) box.scrollTop = box.scrollHeight;
  }, [live, expanded, thought.text]);

  return <div className="reasoning">
    {live ? <>
      <div className="thinking-heading">Thinking...
        <button className="text-link" type="button" aria-expanded={expanded}
          onClick={() => {
            if (preview.current) preview.current.scrollTop = 0;
            setExpanded(!expanded);
          }}>{expanded ? "See less" : "Show all"}</button>
      </div>
      <div ref={preview} className={expanded ? "live-thought expanded" : "live-thought"}>{thought.text}</div>
    </> : <>
      <button className="text-link" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {thought.seconds === 0 ? "Thought for less than 1s" : "Thought for " + thought.seconds + "s"}
      </button>
      <div className="thought-body" inert={!open}><div>{thought.text}</div></div>
    </>}
  </div>;
}
