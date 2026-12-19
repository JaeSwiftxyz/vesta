import { attachmentInfo, formatCount, formatSize } from "../lib/attachments.js";
import type { AttachedFile, AttachmentInfo } from "../lib/attachments.js";

function Meta({ file }: { file: AttachmentInfo }) {
  return <span className="file-meta">{file.rows !== undefined && file.columns !== undefined
    ? `${file.rows.toLocaleString()} rows, ${file.columns.toLocaleString()} cols`
    : `${formatSize(file.size)}, about ${formatCount(file.tokens)} tokens`}</span>;
}

// Removable chips under the message box, before sending.
export function AttachmentChips({ files, onRemove }: { files: AttachedFile[]; onRemove: (id: string) => void }) {
  if (!files.length) return null;
  return (
    <ul className="file-chips" aria-label="Attached files">
      {files.map(file => (
        <li key={file.id} className="file-chip">
          <span className="file-kind" aria-hidden="true">{file.kind === "pdf" ? "PDF" : "TXT"}</span>
          <span className="file-text">
            <span className="file-name" title={file.name}>Parsed {file.name}</span>
            <Meta file={attachmentInfo(file)} />
          </span>
          <button type="button" className="icon-btn" aria-label={`Remove ${file.name}`} onClick={() => onRemove(file.id)}>
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}

// Compact read only chips on a sent message. The file text itself is only
// kept in memory, so the chip says so.
export function SentFiles({ files, kept }: { files: AttachmentInfo[]; kept: boolean }) {
  return (
    <ul className="file-chips sent" aria-label="Attached files">
      {files.map(file => (
        <li key={file.id} className="file-chip">
          <span className="file-kind" aria-hidden="true">{file.kind === "pdf" ? "PDF" : "TXT"}</span>
          <span className="file-text">
            <span className="file-name" title={file.name}>{file.name}</span>
            <Meta file={file} />
            <span className="file-meta">{kept ? "Not kept after reload" : "No longer available. Attach it again."}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
