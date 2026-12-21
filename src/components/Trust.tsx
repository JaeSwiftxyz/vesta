import { useRef, useState, type MouseEventHandler, type ReactNode, type RefObject } from "react";
import { author, browser, repo, site, standalone, tagline } from "../config/mode";
import { support } from "../config/support";
import { setSharing, sharingState } from "../lib/analytics";
import { Popup } from "./Popup";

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

export function GetStarted({ openSettings, openSafety }: {
  openSettings: MouseEventHandler<HTMLButtonElement>;
  openSafety: MouseEventHandler<HTMLButtonElement>;
}) {
  return <div className="getting-started">
    <section className="get-started" aria-labelledby="get-started-title">
      <h1 id="get-started-title">Get started with Vesta</h1>
      <p className="start-tagline">{tagline}</p>
      <p className="welcome-note">Use your Venice API key to start chatting and see what each reply costs.</p>
      <div className="welcome-actions">
        <button type="button" className="btn btn-primary" onClick={openSettings}>I already have a Venice API key</button>
        <a className="btn btn-ghost" href={support.veniceReferralUrl} target="_blank" rel="noopener noreferrer">Need a key? Get one on Venice</a>
        <small>This is Josh's referral link. Using it is optional.</small>
      </div>
      <p className="welcome-note">You can also open <Link href={apiSettings}>Venice API settings</Link> directly.</p>
      <details>
        <summary>How to set up a key</summary>
        <ol>
          <li>Sign in to Venice and open API settings.</li>
          <li>Click Generate New API Key, choose Inference Only and set a small spending limit.</li>
          <li>Copy the key. Venice only shows it once.</li>
          <li>Choose I already have a Venice API key, paste it and press Save key.</li>
        </ol>
      </details>
      <button type="button" className="text-link" onClick={openSafety}>Is this safe?</button>
    </section>
  </div>;
}

export function Safety({ panel }: { panel: RefObject<HTMLDialogElement | null> }) {
  return <Popup panel={panel} className="trust" label="Is this safe?">
      <h2>Is this safe?</h2>
      <p>Vesta is an independent project and is not made by or affiliated with Venice.ai.</p>
      <p>GitHub builds the official app from the same open code you can read at <Link href={repo}>github.com/TheBlockchainGods/vesta</Link>.</p>
      {standalone ? <>
        <p>Your key stays on your device and goes directly to Venice with requests. The people who make Vesta never see your key. Venice charges your account and receives the messages, instructions and images you send.</p>
        <p>In a browser, closing the tab clears the key unless you choose Remember on this device. Remember saves it, not encrypted, in this browser. Use it only on a computer you trust. Restoring a closed tab can bring the key back. Forget key removes it from this tab and from the remembered copy.</p>
        <p>On desktop the key stays in memory until you quit. If you choose Remember on this device, it is saved in Windows Credential Manager or Mac Keychain.</p>
        {browser
          ? <p>This page sends your requests only to Venice. The only other connections are Cloudflare's cookieless visit counter and Vesta's anonymous usage counts, both on this website.</p>
          : <p>This page can only contact Venice. The desktop app makes that connection for you. Official desktop builds also send anonymous usage counts to vesta.theblockchaingods.com.</p>}
      </> : <>
        <p>Your key lives in the .env file on your computer. The local helper sends it to Venice with your requests. Venice charges your account and receives the messages, instructions and images you send.</p>
        <p>Your browser talks to the helper on your computer. The helper makes the API requests to Venice. It also passes anonymous usage counts to vesta.theblockchaingods.com unless you set VESTA_ANALYTICS=off in .env.</p>
      </>}
      <p>All versions bundle their fonts. No ads, cookies, or personal tracking.</p>
      <p>Vesta counts anonymous usage, like how many people open it each day, which features and models get used and which error codes appear. It never sends your key, messages, prompts, file names, file contents or anything that identifies you. There is no user ID, and the counter does not store IP addresses. Each count carries only coarse labels, such as the app version, your type of operating system and the week you first opened Vesta. Turn it off in Settings. Vesta sends nothing when your browser asks sites not to track.</p>
      <p>Chats and presets stay on this device. Clearing site or app data can erase them. Save important chats first.</p>
      <p>Downloads include checksums, which are fingerprints that prove your file was not changed. The Windows installer is not code signed and the Mac app is not notarized, so your computer may show a warning. Only download from the official links below. The README has the steps.</p>
      <h3>Check it yourself</h3>
      <ol>
        <li>Click the version in the footer to see the exact code for an official build. Local previews have no published version.</li>
        {browser
          ? <li>In the browser, press F12, open Network and send a message. Chat requests go only to api.venice.ai. The only other requests are Cloudflare's cookieless visit count and the anonymous usage counts sent to /api/e on this website. Open one to see exactly what it holds. Keep Venice request details private. They include your key.</li>
          : standalone
            ? <li>In the browser, press F12, open Network and send a message. Requests go only to api.venice.ai. Keep request details private. They include your key.</li>
            : <li>In your browser, press F12, open Network and send a message to see the request to your local helper.</li>}
        <li>Open <Link href={repo + "/actions"}>GitHub Actions</Link> to see how GitHub built and published it.</li>
      </ol>
      <p>Only <Link href={site}>vesta.theblockchaingods.com</Link> and <Link href={repo + "/releases"}>GitHub Releases</Link> are official. Copies elsewhere are not ours.</p>
      <SupportNote />
      <form method="dialog"><button className="btn btn-primary">Close</button></form>
    </Popup>;
}

function EnterSetting({ enterSends, onEnterSends }: { enterSends: boolean; onEnterSends: (value: boolean) => void }) {
  return <>
    <label className="preference"><input type="checkbox" checked={enterSends}
      onChange={event => onEnterSends(event.target.checked)} /> Press Enter to send on desktop</label>
    <p>Off by default, so Enter adds a new line and Ctrl+Enter or Cmd+Enter sends. On phones and tablets, Enter always adds a new line.</p>
  </>;
}

function UsageSetting() {
  const [state, setState] = useState(sharingState);
  return <>
    <label className="preference"><input type="checkbox" checked={state.on && !state.blockedBy} disabled={!!state.blockedBy}
      onChange={event => {
        setSharing(event.target.checked);
        setState(sharingState());
      }} /> Share anonymous usage counts</label>
    <p>{state.blockedBy === "browser"
      ? "Off because your browser asks sites not to track. Vesta sends no usage counts."
      : state.blockedBy === "helper"
        ? "Off because VESTA_ANALYTICS=off is set in .env."
        : "Counts like daily opens, replies and error codes help improve Vesta. Never your key, messages, files or anything that identifies you."}</p>
  </>;
}

export function Settings({ enterSends, onEnterSends, connected, remembered, failed, save, close, cancel, openSafety }: {
  enterSends: boolean;
  onEnterSends: (value: boolean) => void;
  connected: boolean;
  remembered: boolean;
  failed: boolean;
  save: (value: string | null, remember: boolean) => Promise<boolean>;
  close: () => void;
  cancel: () => void;
  openSafety: MouseEventHandler<HTMLButtonElement>;
}) {
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const check = useRef<HTMLInputElement>(null);
  async function submit(forget: boolean) {
    const value = field.current!.value.trim();
    setBusy(true);
    try {
      if (await save(forget ? null : value, !!check.current?.checked)) {
        if (!forget) field.current!.value = "";
        if (forget && check.current) check.current.checked = false;
        close();
      }
    } finally {
      setBusy(false);
    }
  }
  if (!standalone) return <>
    <h2>Settings</h2>
    <p>Your Venice API key is set in the .env file on this computer. Restart Vesta after changing it.</p>
    <EnterSetting enterSends={enterSends} onEnterSends={onEnterSends} />
    <UsageSetting />
    <div className="key-actions">
      <Link href={apiSettings}>Venice API settings</Link>
      <button type="button" className="text-link" onClick={openSafety}>Is this safe?</button>
      <button type="button" className="btn btn-ghost" onClick={cancel}>Cancel</button>
    </div>
  </>;
  return <form className="key-form" autoComplete="off" onSubmit={(event) => {
    event.preventDefault();
    void submit(false);
  }}>
    <h2>Settings</h2>
    {failed && <p className="key-error" role="alert">Could not update key storage. Check your device settings and try again.</p>}
    <label>Venice API key
      <input data-popup-focus ref={field} type="password" autoComplete="off" spellCheck={false} required={!connected} disabled={busy}
        pattern="\S+" placeholder={connected ? "Key saved. Paste a new key to replace it." : "Paste your key here"} />
    </label>
    <p>Use an Inference Only key with a spending limit. {browser
      ? "Your key stays in this browser and is sent only to Venice. It is cleared when you close the tab unless you choose Remember on this device."
      : "Your key stays in memory until you quit unless you choose to remember it."}</p>
    <div className="key-actions">
      <Link href={apiSettings}>Venice API settings</Link>
      <button type="button" className="text-link" onClick={openSafety}>Is this safe?</button>
    </div>
    <label className="remember"><input type="checkbox" ref={check} defaultChecked={remembered} /> Remember on this device</label>
    <p>Do not use Remember on a shared computer.</p>
    <EnterSetting enterSends={enterSends} onEnterSends={onEnterSends} />
    <UsageSetting />
    <div className="key-actions">
      <button className="btn btn-primary" disabled={busy}>Save key</button>
      <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void submit(true)}>Forget key</button>
      <button className="btn btn-ghost" type="button" onClick={cancel}>Cancel</button>
    </div>
  </form>;
}
