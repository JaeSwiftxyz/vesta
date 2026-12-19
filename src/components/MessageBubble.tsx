import { memo, isValidElement, type ReactNode } from "react";
import { standalone } from "../config/mode";
import { OutsideLink, PlainText } from "./OutsideLink";
import ReactMarkdown from "react-markdown";
import { inlineCitations } from "../lib/inlineCitations.js";
import remarkGfm from "remark-gfm";
import type { ChatMessage } from "../types";
import { replyCostTag } from "../lib/replyCost.js";

import { CopyButton } from "./CopyButton";
import { SentFiles } from "./AttachmentChips";
import { hasFileText } from "../lib/fileContext";
import { ReasoningPanel } from "./ReasoningPanel";
import { SourceChips } from "./SourceChips";
import type { Thought } from "../hooks/useStreamChat";

function CodeBlock({ children, className }: { children: string; className?: string }) {
  const language = className?.replace("language-", "") || "code";

  return (
    <div className="code-block">
      <div className="code-toolbar">
        <span>{language}</span>
        <CopyButton text={children} />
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

export const MessageBubble = memo(function MessageBubble({ message, thought }: { message: ChatMessage; thought?: Thought }) {
  const isUser = message.role === "user";
  const answeredBy = message.servedModelId || message.modelId;
  const costLabel = isUser ? null : replyCostTag(message.costUsd, message.costUnknown);

  return (
    <article className={`bubble ${isUser ? "user" : "assistant"}`}>
      <div className="bubble-meta">
        <span className="bubble-who">{isUser ? "You" : answeredBy || "Venice"}</span>
        {costLabel && (
          <span className="reply-cost" aria-label={`Estimated cost ${costLabel}`}>{costLabel}</span>
        )}
        {!isUser && message.content && (
          <CopyButton text={message.content} label="Copy reply" />
        )}
      </div>

      {message.images?.length ? (
        <div className="bubble-images">
          {message.images.map((src, i) => (
            <img key={i} src={src} alt="Attached" width="96" height="96" loading="lazy" decoding="async" />
          ))}
        </div>
      ) : null}

      {message.attachments?.length ? <SentFiles files={message.attachments} kept={hasFileText(message)} /> : null}

      {message.fallbackFrom && <p className="reply-note">Your Venice plan does not include {message.fallbackFrom}. Auto used {answeredBy} instead.</p>}
      {message.refusalRetried && <p className="reply-note">Retried on {answeredBy} (uncensored fallback)</p>}
      {thought && <ReasoningPanel thought={thought} />}
      {isUser ? (
        <div className="bubble-text plain"><PlainText text={message.content} /></div>
      ) : (
        <div className="bubble-text markdown">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[[inlineCitations, message.sources ?? []]]}
            components={{
              a: OutsideLink,
              table({ children }) {
                return <div className="table-scroll" role="region" aria-label="Table" tabIndex={0}>
                  <table>{children}</table>
                </div>;
              },
              ...((standalone || message.webOff) && { img: ({ alt }: { alt?: string }) => <span>{alt}</span> }),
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
            {message.content || (thought ? "" : "…")}
          </ReactMarkdown>
        </div>
      )}
      {!!message.sources?.length && <SourceChips sources={message.sources} />}
      {message.content && <div className="copy-row">
        {!!message.searchFee && <small>Includes ${message.searchFee.toFixed(2)} for web search</small>}
        {message.searchUncertain && <small>Venice did not confirm the web search cost. Your final charge may differ.</small>}
        <CopyButton text={message.content} />
      </div>}
    </article>
  );
});
