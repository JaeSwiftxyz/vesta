import { isValidElement, useState, type ReactNode } from "react";
import { standalone } from "../config/mode";
import { OutsideLink, PlainText } from "./OutsideLink";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage } from "../types";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CodeBlock({ children, className }: { children: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const language = className?.replace("language-", "") || "code";

  return (
    <div className="code-block">
      <div className="code-toolbar">
        <span>{language}</span>
        <button
          type="button"
          className="btn btn-ghost tiny"
          onClick={async () => {
            const ok = await copyText(children);
            if (ok) {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1200);
            }
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

function extractCode(node: ReactNode): { text: string; className?: string } {
  if (!isValidElement(node)) {
    return { text: String(node ?? "") };
  }
  const props = node.props as { className?: string; children?: ReactNode };
  return {
    text: String(props.children ?? "").replace(/\n$/, ""),
    className: props.className,
  };
}

export function MessageBubble({ message }: { message: ChatMessage }) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const answeredBy = message.servedModelId || message.modelId;

  return (
    <article className={`bubble ${isUser ? "user" : "assistant"}`}>
      <div className="bubble-meta">
        <span className="bubble-who">{isUser ? "You" : answeredBy || "Venice"}</span>
        {!isUser && message.content && (
          <button
            type="button"
            className="btn btn-ghost tiny"
            onClick={async () => {
              const ok = await copyText(message.content);
              if (ok) {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1200);
              }
            }}
          >
            {copied ? "Copied" : "Copy reply"}
          </button>
        )}
      </div>

      {message.images?.length ? (
        <div className="bubble-images">
          {message.images.map((src, i) => (
            <img key={i} src={src} alt="Attached" width="96" height="96" loading="lazy" decoding="async" />
          ))}
        </div>
      ) : null}

      {isUser ? (
        <div className="bubble-text plain"><PlainText text={message.content} /></div>
      ) : (
        <div className="bubble-text markdown">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: OutsideLink,
              ...(standalone && { img: ({ alt }: { alt?: string }) => <span>{alt}</span> }),
              pre({ children }) {
                const { text, className } = extractCode(children);
                return <CodeBlock className={className}>{text}</CodeBlock>;
              },
              code({ className, children }) {
                const text = String(children).replace(/\n$/, "");
                if (className || text.includes("\n")) {
                  return <code className={className}>{children}</code>;
                }
                return <code className="inline-code">{children}</code>;
              },
            }}
          >
            {message.content || "…"}
          </ReactMarkdown>
        </div>
      )}
    </article>
  );
}
