import { useRef, useState, type ReactNode } from "react";
import { author, browser, repo, site } from "../config/mode";

export function Link({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

export function SupportNote() {
  return <p className="support-referral">No pressure to tip. Even $1 helps, but a free <Link href={repo}>GitHub star</Link>, a <Link href={author}>follow</Link>, or sharing Venice Chat with a friend helps just as much.</p>;
}

export function Build() {
  return __REVISION__
    ? <Link href={repo + "/commit/" + __REVISION__}>{__REVISION__.slice(0, 8)}</Link>
    : <span>Local preview</span>;
}

export function Safety() {
  const panel = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="text-link" onClick={() => panel.current?.showModal()}>Is this safe?</button>
    <dialog ref={panel} className="trust" aria-label="Is this safe?">
      <h2>Is this safe?</h2>
      <p>GitHub builds and publishes the official app from the same open code you can read at <Link href={repo}>github.com/TheBlockchainGods/venice-chat</Link>. Nobody uploads the app by hand.</p>
      <p>Your key stays on your device and goes directly to Venice with requests. We never see it, store it or pay for it. Venice charges your account and receives the messages, instructions and images you send.</p>
      <p>In a browser, closing the tab normally clears the key unless you choose Remember on this device. Restoring tabs can restore a session. Forget key removes it from this tab and the remembered copy.</p>
      <p>On desktop the key stays in memory until you quit. Remember saves it in Windows Credential Manager or Mac Keychain.</p>
      <p>The page loads its own files and can only contact Venice. The desktop app makes that connection for you. No trackers, ads, analytics or outside fonts.</p>
      <p>Chats and presets stay on this device. Clearing site or app data can erase them. Save important chats first.</p>
      <p>Downloads include checksums so you can check that your file has not changed.</p>
      <h3>Check it yourself</h3>
      <ol>
        <li>Click the version in the footer to see the exact code for an official build. Local previews have no published version.</li>
        <li>In the browser, press F12, open Network and send a message. Requests go only to api.venice.ai. Keep request details private. They include your key.</li>
        <li>Open <Link href={repo + "/actions"}>GitHub Actions</Link> to see how GitHub built and published it.</li>
      </ol>
      <p>Only <Link href={site}>venice.theblockchaingods.com</Link> and <Link href={repo + "/releases"}>GitHub Releases</Link> are official. Copies elsewhere are not ours.</p>
      <SupportNote />
      <button className="btn btn-primary" type="button" onClick={() => panel.current?.close()}>Close</button>
    </dialog>
  </>;
}

export function Settings({ connected, remembered, save, close }: {
  connected: boolean;
  remembered: boolean;
  save: (value: string | null, remember: boolean) => Promise<void>;
  close?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const check = useRef<HTMLInputElement>(null);
  async function submit(forget: boolean) {
    const value = field.current!.value.trim();
    field.current!.value = "";
    setBusy(true);
    try {
      await save(forget ? null : value, !!check.current?.checked);
      close?.();
    } finally {
      setBusy(false);
    }
  }
  return <form className="key-form" autoComplete="off" onSubmit={(event) => {
    event.preventDefault();
    void submit(false);
  }}>
    <h2>{connected ? "Settings" : "Connect to Venice"}</h2>
    <label>Venice API key
      <input ref={field} type="password" autoComplete="off" spellCheck={false} required={!connected}
        pattern="\S+" placeholder={connected ? "Key saved. Paste a new key to replace it." : "Paste your key here"} />
    </label>
    <p>Use an Inference Only key with a spending limit. {browser
      ? "Your key is kept only in this browser and sent only to Venice."
      : "Your key stays in memory until you quit unless you choose to remember it."}</p>
    <div className="key-actions"><Link href="https://venice.ai/settings/api">Venice API settings</Link><Safety /></div>
    <label className="remember"><input type="checkbox" ref={check} defaultChecked={remembered} /> Remember on this device</label>
    <p>Don't use this on a shared computer.</p>
    <div className="key-actions">
      <button className="btn btn-primary" disabled={busy}>Save key</button>
      <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void submit(true)}>Forget key</button>
      {close && <button className="btn btn-ghost" type="button" onClick={close}>Cancel</button>}
    </div>
  </form>;
}
