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
            Models without it are <span className="text-only">text-only</span>.
          </p>
          <p>Auto chooses a model for your task and spending limit. Private models use Venice's Private tier, which can include partner infrastructure. Anonymized models may run on other providers' servers. Uncensored only starts on in Advanced. Choose Private only to limit Auto to Private models. Each reply shows its estimated cost when Vesta recorded one.</p>
          <p>Web Auto lets Venice decide when to search. Each search adds about $0.01. Web Off stops searches and link reading. Deep favors reasoning models and may cost more. Thinking details stay in this session.</p>
        </div>
        <div className="help-section">
          <h3>Create a video</h3>
          <p>Choose Video and describe your scene. Auto compares live prices. Manual lets you choose a model. Enhance prompt uses separate text credits. Review the prompt and quote before generating.</p>
          <p>Stop checking pauses updates only. Keep Vesta open until the video finishes. Recent videos saves up to 12 clips and 150 MB on this device, removing the oldest first. Download any clips you want to keep. Finished videos are added to Estimated cost.</p>
        </div>
        <div className="help-section">
          <h3>Chat controls</h3>
          <p>Enter adds a line. On desktop, Ctrl+Enter or Cmd+Enter sends your message. You can turn on Enter to send in Settings. On phones and tablets, Enter always adds a new line.</p>
          <p>Attach up to four documents and four images. Vesta reads PDF, text, code, CSV, JSON and Markdown files on your device. Extracted text goes to Venice with your messages in this chat until you reload. After that, attach the files again.</p>
          <p>If Venice is receiving too many requests, wait a few seconds and try again.</p>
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
