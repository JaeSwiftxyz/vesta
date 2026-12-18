import { useRef } from "react";
import { standalone } from "../config/mode";
import { SupportLinks } from "./Support";
import { openPopup, Popup } from "./Popup";

export function Help() {
  const panel = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="btn btn-ghost help-trigger" type="button"
        onClick={(event) => openPopup(panel.current, event.currentTarget)}
        aria-label="Help" aria-haspopup="dialog" aria-controls="help">
        ?
      </button>
      <Popup id="help" panel={panel} className="support-panel help-panel" label="Vesta guide">
        <div className="support-heading">
          <h2>Vesta guide</h2>
        </div>
        <p className="help-intro">{standalone ? "Use Settings to save or forget your Venice API key." : "Local Vesta app. Your key stays on this PC."}</p>
        <div className="help-section">
          <h3>Pick a model</h3>
          <p>Compare input and output prices in the picker. Uncensored models are pinned first.</p>
          <p>
            <code>[vision]</code> on a model means it can read images you attach.
            Models without it are <span className="text-only">text-only</span>. The
            Image button only works on <code>[vision]</code> models.
          </p>
          <p>Auto picks a Venice private-tier model based on your request. You can still pick a specific model instead.</p>
        </div>
        <div className="help-section">
          <h3>Chat controls</h3>
          <p><strong>Instructions</strong> are standing rules the model follows for this chat. Pick or save a preset. The button shows which one is on.</p>
          <p><strong>Ask another model</strong> sends your last question to a different model so you can compare answers.</p>
          <p>Use <strong>Save chat</strong> to download this chat as a Markdown file, which is plain text with simple formatting.</p>
        </div>
        <div className="help-section">
          <p>Tips through <strong>Support</strong> are optional.</p>
          <div className="help-links">
            <SupportLinks />
          </div>
        </div>
        {__VESTA_FAQ__.length > 0 && <details className="help-section">
          <summary>FAQ</summary>
          {__VESTA_FAQ__.map(({ question, answer }) => <div key={question}>
            <h3>{question}</h3>
            <p>{answer}</p>
          </div>)}
        </details>}
      </Popup>
    </>
  );
}
