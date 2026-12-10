import { useState } from "react";
import { Sparkles } from "lucide-react";
import { z } from "zod";
import { API_URL } from "../utils/config";

const taskSchema = z.object({
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(5).max(1000),
  aiSummary: z.string().trim().max(1000).optional(),
  priority: z.enum(["Low", "Medium", "High"]),
  status: z.enum(["Pending", "In Progress", "Completed"]),
});

const emptyForm = {
  title: "",
  description: "",
  aiSummary: "",
  priority: "Medium",
  status: "Pending",
};

function buildInitialForm(editingTask) {
  if (!editingTask) return emptyForm;

  return {
    title: editingTask.title || "",
    description: editingTask.description || "",
    aiSummary: editingTask.aiSummary || "",
    priority: editingTask.priority || "Medium",
    status: editingTask.status || "Pending",
  };
}

function TaskForm({
  onTaskCreated,
  editingTask,
  onTaskUpdated,
  onCancelEdit,
}) {
  const [formData, setFormData] = useState(() => buildInitialForm(editingTask));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [aiError, setAiError] = useState("");

  function handleChange(e) {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  }

  async function handleAutoSummarize() {
    const text = formData.description.trim();
    if (!text) {
      setAiError("Enter a task description first to summarize with AI.");
      return;
    }

    setSummarizing(true);
    setAiError("");

    try {
      const response = await fetch(`${API_URL}/ai/summarize`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: formData.title.trim(),
          text,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "AI summarization failed");
      }

      setFormData((prev) => ({
        ...prev,
        aiSummary: result.summary || "",
      }));
    } catch (error) {
      setAiError(error.message);
    } finally {
      setSummarizing(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (saving) return;

    const result = taskSchema.safeParse(formData);

    if (!result.success) {
      const fieldErrors = {};

      result.error.issues.forEach((issue) => {
        fieldErrors[issue.path[0]] = issue.message;
      });

      setErrors(fieldErrors);
      return;
    }

    setSaving(true);
    setErrors({});

    try {
      let success;

      if (editingTask) {
        success = await onTaskUpdated(result.data);
      } else {
        success = await onTaskCreated(result.data);
      }

      if (success) {
        setFormData(emptyForm);
        setAiError("");
      } else {
        setErrors({
          submit: "Unable to save task. Please try again.",
        });
      }
    } catch (error) {
      setErrors({
        submit: error.message || "Something went wrong.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="task-form" onSubmit={handleSubmit}>
      <h2>{editingTask ? "Edit Task" : "Create New Task"}</h2>

      <div className="form-group">
        <label>Task Title</label>
        <input
          type="text"
          name="title"
          value={formData.title}
          onChange={handleChange}
        />
        {errors.title && <p className="error">{errors.title}</p>}
      </div>

      <div className="form-group">
        <div className="label-row">
          <label>Description</label>
          <button
            type="button"
            className="ai-button"
            onClick={handleAutoSummarize}
            disabled={summarizing || !formData.description.trim()}
          >
            <Sparkles size={15} />
            {summarizing ? "Summarizing..." : "AI Auto-Summarize"}
          </button>
        </div>

        <textarea
          name="description"
          value={formData.description}
          onChange={handleChange}
          placeholder="Describe the task details or paste notes to auto-summarize..."
        />
        {errors.description && (
          <p className="error">{errors.description}</p>
        )}
        {aiError && <p className="error">{aiError}</p>}
      </div>

      {formData.aiSummary && (
        <div className="ai-summary-box">
          <div className="ai-summary-header">
            <span>
              <Sparkles size={14} /> AI Summary
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                setFormData((prev) => ({ ...prev, aiSummary: "" }))
              }
            >
              Clear
            </button>
          </div>
          <p className="ai-summary-text">{formData.aiSummary}</p>
        </div>
      )}

      <div className="form-row">
        <div className="form-group">
          <label>Priority</label>
          <select
            name="priority"
            value={formData.priority}
            onChange={handleChange}
          >
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
          </select>
        </div>

        <div className="form-group">
          <label>Status</label>
          <select
            name="status"
            value={formData.status}
            onChange={handleChange}
          >
            <option value="Pending">Pending</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
      </div>

      {errors.submit && (
        <p className="error">{errors.submit}</p>
      )}

      <div className="form-actions">
        <button
          type="submit"
          className="create-button"
          disabled={saving}
        >
          {saving
            ? "Saving..."
            : editingTask
              ? "Save Changes"
              : "+ Create Task"}
        </button>

        {editingTask && (
          <button
            type="button"
            className="secondary-button"
            onClick={onCancelEdit}
            disabled={saving}
          >
            Cancel Edit
          </button>
        )}
      </div>
    </form>
  );
}

export default TaskForm;
