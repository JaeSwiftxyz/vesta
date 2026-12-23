import { browser, desktop, tagline } from "../config/mode";
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import type { ChatSession } from "../types";
import { openPopup, Popup } from "./Popup";
import { makeBackup, readBackup } from "../lib/chatBackup.js";

const drawerQuery = "(max-width: 900px)";
function watchDrawer(update: () => void) {
  const media = matchMedia(drawerQuery);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
const usesDrawer = () => matchMedia(drawerQuery).matches;

export function Sidebar({
  chats,
  activeId,
  drawer,
  onSelect,
  onNew,
  onRename,
  onDelete,
  onRestore,
}: {
  chats: ChatSession[];
  activeId: string | null;
  drawer: RefObject<HTMLDialogElement | null>;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onRestore: (chats: ChatSession[]) => number;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  function backUp() {
    const url = URL.createObjectURL(new Blob([makeBackup(chats)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `vesta-chats-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Backup saved. Check your Downloads folder.");
  }

  // Made on demand so the page keeps a single file input, the attachment one.
  function pickBackup() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => { if (input.files?.[0]) void restore(input.files[0]); };
    input.click();
  }

  async function restore(file: File) {
    try {
      const added = onRestore(readBackup(await file.text()));
      setStatus(added ? `Restored ${added} ${added === 1 ? "chat" : "chats"}.` : "Those chats are already here.");
    } catch (error) {
      setStatus((error as Error).message);
    }
  }
  const [action, setAction] = useState<{ kind: "rename" | "delete"; chat: ChatSession }>();
  const actionPanel = useRef<HTMLDialogElement>(null);
  const actionTrigger = useRef<HTMLButtonElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const mobile = useSyncExternalStore(watchDrawer, usesDrawer);
  useLayoutEffect(() => {
    if (!action) return;
    if (action.kind === "rename") nameField.current!.value = action.chat.title;
    openPopup(actionPanel.current, actionTrigger.current ?? undefined);
  }, [action]);
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? chats.filter((chat) => {
        if (chat.title.toLowerCase().includes(needle)) return true;
        if (chat.systemPrompt.toLowerCase().includes(needle)) return true;
        return chat.messages.some((message) => message.content.toLowerCase().includes(needle));
      })
    : chats;

  const contents = (
    <>
        <div className="sidebar-top">
          <div className="brand">
            <span className="brand-mark" aria-hidden />
            <div>
              <div className="brand-title">
                <div className="brand-name">Vesta</div>
                <div className="brand-sub">{browser ? "Browser" : desktop ? "Desktop" : "Private · local"}</div>
              </div>
              <div className="brand-tagline">{tagline}</div>
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={onNew}>
            New chat
          </button>
          <input
            className="search-input"
            type="search"
            value={query}
            placeholder="Search chats"
            aria-label="Search chats"
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="key-actions">
            <button type="button" className="btn btn-ghost tiny" onClick={backUp}>Back up chats</button>
            <button type="button" className="btn btn-ghost tiny" onClick={pickBackup}>Restore</button>
          </div>
          <p className="chat-meta backup-status" role="status">{status}</p>
        </div>

        <div className="chat-list" role="list">
          {needle && !visible.length && <p className="chat-meta">No matching chats.</p>}
          {visible.map((chat) => (
            <div
              key={chat.id}
              role="listitem"
              className={`chat-item ${chat.id === activeId ? "active" : ""}`}
            >
              <button
                type="button"
                className="chat-item-main"
                onClick={() => {
                  onSelect(chat.id);
                  drawer.current?.close();
                }}
              >
                <span className="chat-title">{chat.title}</span>
                <span className="chat-meta">
                  {new Date(chat.updatedAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </button>
              <div className="chat-actions">
                <button
                  type="button"
                  className="icon-btn"
                  title="Rename"
                  aria-label="Rename chat"
                  onClick={(event) => {
                    actionTrigger.current = event.currentTarget;
                    setAction({ kind: "rename", chat });
                  }}
                >
                  ✎
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  title="Delete"
                  aria-label="Delete chat"
                  onClick={(event) => {
                    actionTrigger.current = event.currentTarget;
                    setAction({ kind: "delete", chat });
                  }}
                >
                  ⌫
                </button>
              </div>
            </div>
          ))}
        </div>
    </>
  );

  const rename = action?.kind === "rename";
  const title = rename ? "Rename chat" : `Delete “${action?.chat.title}”?`;
  return <>
    {mobile
      ? <Popup panel={drawer} className="chat-drawer" label="Chats">{contents}</Popup>
      : <aside className="sidebar">{contents}</aside>}
    <Popup panel={actionPanel} className="trust chat-action-popup" label={title}>
      <h2>{title}</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        actionPanel.current?.close();
        if (!action) return;
        if (rename) onRename(action.chat.id, nameField.current!.value);
        else onDelete(action.chat.id);
      }}>
        <label hidden={!rename}>Chat name
          <input className="text-input" ref={nameField} data-popup-focus={rename || undefined} />
        </label>
        <div className="key-actions">
          <button className="btn btn-ghost" type="button" data-popup-focus={!rename || undefined}
            onClick={() => actionPanel.current?.close()}>Cancel</button>
          <button className={rename ? "btn btn-primary" : "btn btn-danger"}>{rename ? "Rename" : "Delete"}</button>
        </div>
      </form>
    </Popup>
  </>;
}
