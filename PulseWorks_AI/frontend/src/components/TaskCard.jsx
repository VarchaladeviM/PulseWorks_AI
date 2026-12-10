import { Sparkles } from "lucide-react";

function TaskCard({ task, onEdit, onDelete, onSummarize, summarizingId }) {
  const isSummarizing = summarizingId === task.id;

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
