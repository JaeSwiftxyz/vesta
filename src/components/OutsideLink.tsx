import { createPortal } from "react-dom";
import { useRef, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { author, desktop, repo, site } from "../config/mode";
import { support } from "../config/support";
import { openPopup, Popup } from "./Popup";

const trusted = new Set([
  author, repo, site, "https://venice.ai", "https://venice.ai/settings/api",
  repo + "/releases", repo + "/actions", support.stripeTipUrl, support.veniceReferralUrl,
  ...Object.values(support.sites),
].filter(Boolean).map((url) => new URL(url).href));

function webAddress(raw: string) {
  if (!/^https?:\/\//i.test(raw)) return "";
  try {
    return new URL(raw).href;
  } catch {
    return "";
  }
}

function open(address: string) {
  if (desktop) void openUrl(address);
  else window.open(address, "_blank", "noopener,noreferrer");
}

export function handleDesktopLinks(event: MouseEvent) {
  const anchor = event.target instanceof Element && event.target.closest("a[href]");
  if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
  event.preventDefault();
  const url = webAddress(anchor.href);
  if (url && (event.button === 0 || event.button === 1)) open(url);
}

export function OutsideLink({ href, children }: { href?: string; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const address = webAddress(href ?? "");
  return <>
    <button type="button" className="text-link" onClick={(event) => {
      if (trusted.has(address)) open(address);
      else openPopup(dialog.current, event.currentTarget);
    }}>{children}</button>
    {createPortal(<Popup className="trust" panel={dialog} label="You're leaving Vesta">
      {address ? <>
        <h2>You're leaving Vesta</h2>
        <p>This link goes to an outside website. Vesta does not check or control it, so please only open links you trust. You are responsible for where you go from here.</p>
        <p className="address" dir="ltr">{address}</p>
      </> : <p>This type of link can't be opened from Vesta.</p>}
      <div className="key-actions">
        <button type="button" className="btn btn-primary" data-popup-focus onClick={() => dialog.current?.close()}>Cancel</button>
        {address && <button type="button" className="btn btn-ghost" onClick={() => {
          dialog.current?.close();
          open(address);
        }}>Open link</button>}
      </div>
    </Popup>, document.body)}
  </>;
}

export function PlainText({ text }: { text: string }) {
  return text.split(/(\b[a-z][\w+.-]*:[^\s<>"\x60]+)/gi).map((part, index) =>
    index % 2 ? <OutsideLink key={index} href={part}>{part}</OutsideLink> : part
  );
}
