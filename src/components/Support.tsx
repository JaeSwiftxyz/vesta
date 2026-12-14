import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Build, SupportNote } from "./Trust";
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
  {
    href: x,
    label: "X: @TBG_JUST_G",
    description: "Josh Walker on X",
    icon: <path fill="currentColor" d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.6 5.5 22H2.3l7.4-8.5L2 2h6.5l4.5 6.7L18.9 2Zm-1.1 18h1.7L7.6 3.9H5.8Z" />,
  },
  {
    href: linkedin,
    label: "LinkedIn",
    description: "Josh Walker on LinkedIn",
    icon: <path fill="currentColor" d="M5 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM3 8h4v14H3zm7 0h4v2c.8-1.3 2-2.3 4-2.3 3.5 0 4 2.4 4 5.4V22h-4v-7.6c0-1.8-.3-3-1.8-3-1.7 0-2.2 1.3-2.2 3V22h-4z" />,
  },
  {
    href: justG,
    label: new URL(justG).hostname,
    icon: <path stroke="currentColor" d="M8 3h8v8H8zM3 13h8v8H3zm10 0h8v8h-8z" />,
  },
  {
    href: claudeWar,
    label: new URL(claudeWar).hostname,
    icon: <path stroke="currentColor" d="M14 2H5v20h14V7Zm0 0v5h5M8 12h8m-8 4h8" />,
  },
];

function SupportLink({ href, label, description, icon, footer = false }: typeof links[number] & { footer?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      aria-label={`${description ?? label} (opens in new tab)`}>
      {footer ? <>
        <svg className="credit-link-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
          {icon}
        </svg>
        <span className="credit-link-label">{label}</span>
      </> : label}
    </a>
  );
}

export function SupportLinks({ grouped = false }: { grouped?: boolean }) {
  if (grouped) {
    return (
      <>
        <span className="credit-link-group">{links.slice(0, 2).map((link) => <SupportLink key={link.href} {...link} footer />)}</span>
        <span className="credit-link-group">{links.slice(2).map((link) => <SupportLink key={link.href} {...link} footer />)}</span>
      </>
    );
  }

  return links.map((link) => <SupportLink key={link.href} {...link} />);
}

export function Credit({ openSettings, openSafety }: { openSettings: () => void; openSafety: () => void }) {
  return (
    <footer className="credit" aria-label="Vesta">
      <span className="credit-byline">Made by <strong>Josh Walker</strong> AKA <strong>JUST G</strong></span>
      <span className="credit-actions">
        <span className="credit-links"><SupportLinks grouped /></span>
        <span className="trust-links">
          <button className="text-link" type="button" onClick={openSettings}>Settings</button>
          <button className="text-link" type="button" onClick={openSafety}>Is this safe?</button>
          <Build />
        </span>
      </span>
    </footer>
  );
}
