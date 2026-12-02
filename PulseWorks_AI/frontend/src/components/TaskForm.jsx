
import { useState } from "react";
import { z } from "zod";

// Zod validation schema
const taskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must contain at least 3 characters")
    .max(50, "Title cannot exceed 50 characters"),

  description: z
    .string()
    .trim()
    .min(5, "Description must contain at least 5 characters")
    .max(200, "Description cannot exceed 200 characters"),

  priority: z.enum(["Low", "Medium", "High"]),

  status: z.enum(["Pending", "In Progress", "Completed"]),
});

function TaskForm({ onTaskCreated }) {
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    priority: "Medium",
    status: "Pending",
  });

  const [errors, setErrors] = useState({});

  function handleChange(event) {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function handleSubmit(event) {
    event.preventDefault();

    const result = taskSchema.safeParse(formData);

    if (!result.success) {
      const fieldErrors = {};

      result.error.issues.forEach((issue) => {
        fieldErrors[issue.path[0]] = issue.message;
      });

      setErrors(fieldErrors);
      return;
    }

    onTaskCreated({
      ...result.data,
      id: Date.now(),
    });

    setFormData({
      title: "",
      description: "",
      priority: "Medium",
      status: "Pending",
    });

    setErrors({});
  }

  return (
    <form className="task-form" onSubmit={handleSubmit}>
      <h2>Create New Task</h2>

      <div className="form-group">
        <label>Task Title</label>
        <input
          type="text"
          name="title"
          placeholder="Enter task title"
          value={formData.title}
          onChange={handleChange}
        />
        {errors.title && (
          <p className="error">{errors.title}</p>
        )}
      </div>

      <div className="form-group">
        <label>Description</label>
        <textarea
          name="description"
          placeholder="Enter task description"
          value={formData.description}
          onChange={handleChange}
        />
        {errors.description && (
          <p className="error">{errors.description}</p>
        )}
      </div>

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

      <button type="submit" className="create-button">
        + Create Task
      </button>
    </form>
  );
}

export default TaskForm;
