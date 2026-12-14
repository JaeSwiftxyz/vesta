import { useRef, useState, type ReactNode, type Ref } from "react";
import { author, browser, repo, site, standalone, tagline } from "../config/mode";
import { support } from "../config/support";

const apiSettings = "https://venice.ai/settings/api";

export function Link({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

export function SupportNote() {
  return <p className="support-referral">No pressure to tip. Even $1 helps, but a free <Link href={repo}>GitHub star</Link>, a <Link href={author}>follow</Link>, or sharing Vesta with a friend helps just as much.</p>;
}

export function Build() {
  return __REVISION__
    ? <Link href={repo + "/commit/" + __REVISION__}>{__REVISION__.slice(0, 8)}</Link>
    : standalone ? null : <span>Local preview</span>;
}

export function GetStarted({ openSettings, openSafety }: { openSettings: () => void; openSafety: () => void }) {
  return <div className="getting-started">
    <section className="get-started" aria-labelledby="get-started-title">
      <h1 id="get-started-title">Get started with Vesta</h1>
      <p className="start-tagline">{tagline}</p>
      <div className="start-actions">
        <span>Already have a key?</span>
        <button type="button" className="btn btn-ghost" onClick={openSettings}>Open Settings</button>
      </div>
      <ol>
        <li>
          <div className="start-actions">
            <strong>Open Venice API settings</strong>
            <a className="btn btn-primary" href={apiSettings} target="_blank" rel="noopener noreferrer">Get your key</a>
          </div>
          <p>Sign in or create a free Venice account.</p>
          <p>New to Venice? <Link href={support.veniceReferralUrl}>Create a free account with Josh's referral link.</Link></p>
        </li>
        <li>Click Generate New API Key, choose Inference Only, and set a small spending limit.</li>
        <li>Copy the key. Venice only shows it once.</li>
        <li>Click Settings, paste your key and press Save key. Then start chatting.</li>
      </ol>
      <button type="button" className="text-link" onClick={openSafety}>Is this safe?</button>
    </section>
  </div>;
}

export function Safety({ panel }: { panel: Ref<HTMLDialogElement> }) {
  return <dialog ref={panel} className="trust" aria-label="Is this safe?">
      <h2>Is this safe?</h2>
      <p>Vesta is an independent project and is not made by or affiliated with Venice.ai.</p>
      <p>GitHub builds and publishes the official app from the same open code you can read at <Link href={repo}>github.com/TheBlockchainGods/vesta</Link>. Nobody uploads the app by hand.</p>
      {standalone ? <>
        <p>Your key stays on your device and goes directly to Venice with requests. We never see it, store it or pay for it. Venice charges your account and receives the messages, instructions and images you send.</p>
        <p>In a browser, closing the tab normally clears the key unless you choose Remember on this device. Restoring tabs can restore a session. Forget key removes it from this tab and the remembered copy.</p>
        <p>On desktop the key stays in memory until you quit. Remember saves it in Windows Credential Manager or Mac Keychain.</p>
        <p>The page loads its own files and can only contact Venice. The desktop app makes that connection for you. No trackers, ads, analytics or outside fonts.</p>
      </> : <>
        <p>Your key lives in the .env file on your computer. The local helper sends it to Venice with your requests. Venice charges your account and receives the messages, instructions and images you send.</p>
        <p>Your browser talks to the helper on your computer. The helper makes the API requests to Venice.</p>
      </>}
      <p>Chats and presets stay on this device. Clearing site or app data can erase them. Save important chats first.</p>
      <p>Downloads include checksums so you can check that your file has not changed.</p>
      <h3>Check it yourself</h3>
      <ol>
        <li>Click the version in the footer to see the exact code for an official build. Local previews have no published version.</li>
        {standalone
          ? <li>In the browser, press F12, open Network and send a message. Requests go only to api.venice.ai. Keep request details private. They include your key.</li>
          : <li>In your browser, press F12, open Network and send a message to see the request to your local helper.</li>}
        <li>Open <Link href={repo + "/actions"}>GitHub Actions</Link> to see how GitHub built and published it.</li>
      </ol>
      <p>Only <Link href={site}>vesta.theblockchaingods.com</Link> and <Link href={repo + "/releases"}>GitHub Releases</Link> are official. Copies elsewhere are not ours.</p>
      <SupportNote />
      <form method="dialog"><button className="btn btn-primary">Close</button></form>
    </dialog>;
}

export function Settings({ connected, remembered, failed, save, close, openSafety }: {
  connected: boolean;
  remembered: boolean;
  failed: boolean;
  save: (value: string | null, remember: boolean) => Promise<boolean>;
  close: () => void;
  openSafety: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const check = useRef<HTMLInputElement>(null);
  async function submit(forget: boolean) {
    const value = field.current!.value.trim();
    field.current!.value = "";
    setBusy(true);
    try {
      if (await save(forget ? null : value, !!check.current?.checked)) close();
    } finally {
      setBusy(false);
    }
  }
  if (!standalone) return <>
    <h2>Settings</h2>
    <p>Your Venice API key is set in the .env file on this computer. Restart Vesta after changing it.</p>
    <div className="key-actions">
      <Link href={apiSettings}>Venice API settings</Link>
      <button type="button" className="text-link" onClick={openSafety}>Is this safe?</button>
      <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
    </div>
  </>;
  return <form className="key-form" autoComplete="off" onSubmit={(event) => {
    event.preventDefault();
    void submit(false);
  }}>
    <h2>Settings</h2>
    {failed && <p className="key-error" role="alert">Could not update key storage. Check your device settings and try again.</p>}
    <label>Venice API key
      <input ref={field} type="password" autoComplete="off" spellCheck={false} required={!connected}
        pattern="\S+" placeholder={connected ? "Key saved. Paste a new key to replace it." : "Paste your key here"} />
    </label>
    <p>Use an Inference Only key with a spending limit. {browser
      ? "Your key is kept only in this browser and sent only to Venice."
      : "Your key stays in memory until you quit unless you choose to remember it."}</p>
    <div className="key-actions">
      <Link href={apiSettings}>Venice API settings</Link>
      <button type="button" className="text-link" onClick={openSafety}>Is this safe?</button>
    </div>
    <label className="remember"><input type="checkbox" ref={check} defaultChecked={remembered} /> Remember on this device</label>
    <p>Don't use this on a shared computer.</p>
    <div className="key-actions">
      <button className="btn btn-primary" disabled={busy}>Save key</button>
      <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void submit(true)}>Forget key</button>
      <button className="btn btn-ghost" type="button" onClick={close}>Cancel</button>
    </div>
  </form>;
}
