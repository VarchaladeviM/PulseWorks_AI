import { FileText, Paperclip, Sparkles, Trash2, MessageSquareQuote } from "lucide-react";

function TaskCard({
  task,
  onEdit,
  onDelete,
  onSummarize,
  summarizingId,
  onUploadAttachment,
  onDeleteAttachment,
  uploadingId,
  onAskDocuments,
}) {
  const isSummarizing = summarizingId === task.id;
  const isUploading = uploadingId === task.id;
  const attachments = task.attachments || [];
  const hasIndexedDocs = attachments.some((att) => att.vectorStatus === "indexed");

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (file && onUploadAttachment) {
      onUploadAttachment(task.id, file);
    }
    event.target.value = "";
  }

  return (
    <div className="task-card">
      <h3>{task.title}</h3>

      <p>{task.description}</p>

      {task.aiSummary && (
        <div className="task-ai-summary">
          <strong>
            <Sparkles size={13} /> AI Summary
          </strong>
          <p>{task.aiSummary}</p>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="task-attachments">
          <strong>
            <Paperclip size={13} /> Attachments ({attachments.length})
          </strong>
          {attachments.map((att) => (
            <div className="attachment-item" key={att._id}>
              <a
                href={att.url}
                target="_blank"
                rel="noreferrer"
                className="attachment-link"
              >
                <FileText size={13} />
                <span>{att.originalName}</span>
              </a>

              <div className="attachment-meta">
                {att.vectorStatus === "indexed" && (
                  <span className="attachment-badge indexed">
                    {att.indexedChunks} chunks
                  </span>
                )}
                {att.vectorStatus === "failed" && (
                  <span className="attachment-badge failed">No text</span>
                )}
                {onDeleteAttachment && (
                  <button
                    type="button"
                    className="icon-delete-button"
                    onClick={() => onDeleteAttachment(task.id, att._id)}
                    title="Remove attachment"
                    aria-label={`Remove ${att.originalName}`}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="task-details">
        <span className="status">{task.status}</span>
        <span className="priority">{task.priority}</span>
      </div>

      <div className="task-actions">
        {onSummarize && (
          <button
            type="button"
            className="ai-button"
            onClick={() => onSummarize(task)}
            disabled={isSummarizing}
          >
            <Sparkles size={14} />
            {isSummarizing ? "Summarizing..." : "AI Summarize"}
          </button>
        )}

        {onUploadAttachment && (
          <label className={`upload-label ${isUploading ? "disabled" : ""}`}>
            <Paperclip size={14} />
            {isUploading ? "Uploading..." : "Attach File"}
            <input
              type="file"
              accept=".pdf,.txt,.md,.csv,.json,.jpg,.jpeg,.png,.webp,.gif"
              onChange={handleFileChange}
              disabled={isUploading}
              hidden
            />
          </label>
        )}

        {hasIndexedDocs && onAskDocuments && (
          <button
            type="button"
            className="ai-button"
            onClick={() => onAskDocuments(task.id)}
          >
            <MessageSquareQuote size={14} />
            Ask Docs
          </button>
        )}

        <button
          type="button"
          className="secondary-button"
          onClick={() => onEdit(task)}
        >
          Edit
        </button>

        <button
          type="button"
          className="delete-button"
          onClick={() => onDelete(task.id)}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

export default TaskCard;
