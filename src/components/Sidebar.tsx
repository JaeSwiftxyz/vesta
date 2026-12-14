import { browser, desktop, tagline } from "../config/mode";
import { useState } from "react";
import type { ChatSession } from "../types";

export function Sidebar({
  chats,
  activeId,
  open,
  onClose,
  onSelect,
  onNew,
  onRename,
  onDelete,
}: {
  chats: ChatSession[];
  activeId: string | null;
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? chats.filter((chat) => {
        if (chat.title.toLowerCase().includes(needle)) return true;
        if (chat.systemPrompt.toLowerCase().includes(needle)) return true;
        return chat.messages.some((message) => message.content.toLowerCase().includes(needle));
      })
    : chats;

  return (
    <>
      <div
        className={`sidebar-backdrop ${open ? "show" : ""}`}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside className={`sidebar ${open ? "open" : ""}`}>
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
                  onClose();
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
                  onClick={() => {
                    const next = window.prompt("Rename chat", chat.title);
                    if (next != null) onRename(chat.id, next);
                  }}
                >
                  ✎
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  title="Delete"
                  aria-label="Delete chat"
                  onClick={() => {
                    if (window.confirm(`Delete “${chat.title}”?`)) onDelete(chat.id);
                  }}
                >
                  ⌫
                </button>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}
