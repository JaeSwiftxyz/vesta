import { standalone } from "../config/mode";
import { SupportLinks } from "./Support";

export function Help() {
  return (
    <>
      <button className="btn btn-ghost help-trigger" type="button" popoverTarget="help"
        aria-label="Help" aria-haspopup="dialog" aria-controls="help">
        ?
      </button>
      <section id="help" className="support-panel help-panel" role="dialog" popover="auto"
        aria-labelledby="help-title"
        onToggle={(event) => {
          if (event.newState === "open") {
            event.currentTarget.scrollTop = 0;
            event.currentTarget.querySelector("button")?.focus({ preventScroll: true });
          }
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next && !event.currentTarget.contains(next) && !next.matches(".help-trigger")) {
            event.currentTarget.hidePopover();
          }
        }}
      >
        <div className="support-heading">
          <h2 id="help-title">Venice Chat guide</h2>
          <button className="icon-btn" type="button" popoverTarget="help"
            popoverTargetAction="hide" aria-label="Close help">×</button>
        </div>
        <p className="help-intro">{standalone ? "Use Settings to save or forget your Venice API key." : "Local Venice chat. Your key stays on this PC."}</p>
        <div className="help-section">
          <h3>Pick a model</h3>
          <p>Compare input and output prices in the picker. Uncensored models are pinned first.</p>
          <p>
            <code>[vision]</code> on a model means it can read images you attach.
            Models without it are <span className="text-only">text-only</span>, so the
            Image button only works on <code>[vision]</code> models.
          </p>
        </div>
        <div className="help-section">
          <h3>Chat controls</h3>
          <p><strong>Instructions</strong> = standing rules for this chat. Pick or save a preset; the button shows which one is on.</p>
          <p><strong>Ask another model</strong> = re-send your last question to a different model to compare answers.</p>
          <p>Use <strong>Save chat</strong> to download Markdown.</p>
        </div>
        <div className="help-section">
          <p>Tips through <strong>Support</strong> are optional.</p>
          <div className="help-links">
            <SupportLinks />
          </div>
        </div>
      </section>
    </>
  );
}
