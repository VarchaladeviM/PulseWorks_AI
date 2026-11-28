
function TaskCard({ title, description, status, priority }) {
  return (
    <div className="task-card">
      <h3>{title}</h3>

      <p>{description}</p>

      <div className="task-details">
        <span className="status">{status}</span>
        <span className="priority">{priority}</span>
      </div>
    </div>
  );
}

export default TaskCard;
