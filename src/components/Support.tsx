import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { standalone } from "../config/mode";
import { Build, Safety, SupportNote } from "./Trust";
import { QRCodeSVG } from "qrcode.react";
import { support } from "../config/support";

function trapTab(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Tab") return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>("button, a[href]");
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.target === event.currentTarget || event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

export function Support() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        className="btn support-trigger"
        ref={trigger}
        type="button"
        popoverTarget="support"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="support"
      >
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 21 3.8 12.6C-1.8 6.5 6.6-1 12 5.6 17.4-1 25.8 6.5 20.2 12.6Z" />
        </svg>
        Support
      </button>
      <div
        id="support"
        className="support-panel"
        popover="auto"
        tabIndex={-1}
        role="dialog"
        aria-labelledby="support-title"
        onToggle={(event) => {
          const visible = event.newState === "open";
          setOpen(visible);
          if (visible) {
            event.currentTarget.scrollTop = 0;
            close.current?.focus({ preventScroll: true });
          } else {
            setExpanded("");
          }
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next && next !== trigger.current && !event.currentTarget.contains(next)) {
            event.currentTarget.hidePopover();
          }
        }}
        onKeyDown={trapTab}
      >
        <div className="support-heading">
          <h2 id="support-title">Free forever. Tips keep it going.</h2>
          <button
            type="button"
            ref={close}
            className="icon-btn"
            aria-label="Close support"
            popoverTarget="support"
            popoverTargetAction="hide"
          >
            ×
          </button>
        </div>
        {support.stripeTipUrl && (
          <a className="btn btn-primary support-card" href={support.stripeTipUrl}
            target="_blank" rel="noopener noreferrer">
            Tip by card with Stripe
          </a>
        )}
        {open && support.crypto.map((coin) => (
          <Wallet
            key={coin.name}
            coin={coin}
            expanded={expanded === coin.name}
            onToggle={() => setExpanded(expanded === coin.name ? "" : coin.name)}
          />
        ))}
        {support.veniceReferralUrl && (
          <p className="support-referral">
            Want Venice's web app too? Go Pro with my{" "}
            <a href={support.veniceReferralUrl} target="_blank" rel="noopener noreferrer">
              referral link
            </a>{" "}
            and we both get $10 in API credits.
          </p>
        )}
        <SupportNote />
        <div className="support-links">
          <SupportLinks />
        </div>
      </div>
    </>
  );
}

function Wallet({ coin, expanded, onToggle }: {
  coin: typeof support.crypto[number];
  expanded: boolean;
  onToggle: () => void;
}) {
  const { name, chain, address } = coin;
  const [status, setStatus] = useState("Copy");
  const timer = useRef<number>(undefined);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    // A wallet can be taller than the space below the sticky heading on phones.
    if (expanded) row.current?.scrollIntoView({ block: "end" });
  }, [expanded]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setStatus("Copied");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setStatus("Copy"), 1600);
    } catch {
      setStatus("Retry");
    }
  }

  return (
    <div className="wallet" ref={row}>
      <div className="wallet-info">
        <strong>{name}</strong>
        <span>{chain}</span>
      </div>
      <div className="wallet-actions">
        <code title={address}>{address.slice(0, 6)}...{address.slice(-6)}</code>
        <button type="button" className="btn btn-ghost" onClick={copy}
          aria-label={`${status} ${name} address`} aria-live="polite">
          {status}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onToggle}
          aria-expanded={expanded} aria-label={`QR code for ${name}`}>
          QR
        </button>
      </div>
      {expanded && (
        <QRCodeSVG value={address} size={160} marginSize={4} title={`${name} address`} />
      )}
      {status === "Retry" && (
        <p role="alert">Copy failed. Select the address to copy it manually.<br />
          <code>{address}</code>
        </p>
      )}
    </div>
  );
}

const { x, linkedin, justG, claudeWar } = support.sites;
const links = [
  { href: x, label: "X: @TBG_JUST_G", description: "Josh Walker on X" },
  { href: linkedin, label: "LinkedIn", description: "Josh Walker on LinkedIn" },
  { href: justG, label: new URL(justG).hostname },
  { href: claudeWar, label: new URL(claudeWar).hostname },
];

function SupportLink({ href, label, description }: typeof links[number]) {
  return (
    <a key={href} href={href} target="_blank" rel="noopener noreferrer"
      aria-label={`${description ?? label} (opens in new tab)`}>
      {label}
    </a>
  );
}

export function SupportLinks({ grouped = false }: { grouped?: boolean }) {
  if (grouped) {
    return (
      <>
        <span className="credit-link-group">{links.slice(0, 2).map((link) => <SupportLink key={link.href} {...link} />)}</span>
        <span className="credit-link-group">{links.slice(2).map((link) => <SupportLink key={link.href} {...link} />)}</span>
      </>
    );
  }

  return links.map((link) => <SupportLink key={link.href} {...link} />);
}

export function Credit({ openSettings }: { openSettings?: () => void }) {
  return (
    <footer className="credit">
      <span>Made by <strong>Josh Walker</strong> AKA <strong>JUST G</strong></span>
      <span className="credit-links"><SupportLinks grouped /></span>
      {standalone && <span className="trust-links">
        {openSettings && <button className="text-link" type="button" onClick={openSettings}>Settings</button>}
        <Safety /><Build />
      </span>}
    </footer>
  );
}
