import { useEffect, useMemo, useState } from "react";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import TaskCard from "../components/TaskCard";
import TaskForm from "../components/TaskForm";

const initialTasks = [];

function readTasks() {
  try {
    const saved = JSON.parse(
      localStorage.getItem("pulseworks-tasks") || "[]"
    );

    return Array.isArray(saved) ? saved : initialTasks;
  } catch {
    return initialTasks;
  }
}

export default function Dashboard() {
  const [activePage, setActivePage] = useState(() => {
    const page = window.location.hash.slice(1);

    return ["dashboard", "tasks", "analytics", "settings"].includes(page)
      ? page
      : "dashboard";
  });

  const [tasks, setTasks] = useState(readTasks);
  const [searchTerm, setSearchTerm] = useState("");
  const [editingTask, setEditingTask] = useState(null);

  const [apiState, setApiState] = useState({
    loading: false,
    error: "",
    message: "",
  });

  const [settings, setSettings] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("pulseworks-settings") ||
          '{"notifications":true,"compact":false}'
      );
    } catch {
      return { notifications: true, compact: false };
    }
  });

  // Save tasks in localStorage
  useEffect(() => {
    localStorage.setItem("pulseworks-tasks", JSON.stringify(tasks));
  }, [tasks]);

  // Save settings
  useEffect(() => {
    localStorage.setItem("pulseworks-settings", JSON.stringify(settings));

    document.body.classList.toggle(
      "compact-mode",
      settings.compact
    );
  }, [settings]);

  // Navigation
  function navigate(page) {
    setActivePage(page);
    window.location.hash = page;
  }

  useEffect(() => {
    const onHashChange = () => {
      const page = window.location.hash.slice(1);

      if (
        ["dashboard", "tasks", "analytics", "settings"].includes(page)
      ) {
        setActivePage(page);
      }
    };

    window.addEventListener("hashchange", onHashChange);

    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  // CREATE TASK
  function addTask(task) {
    setTasks((previous) => [...previous, task]);

    setApiState({
      loading: false,
      error: "",
      message: "Task created successfully.",
    });
  }

  // UPDATE TASK
  function updateTask(updatedTask) {
    setTasks((previous) =>
      previous.map((task) =>
        task.id === updatedTask.id ? updatedTask : task
      )
    );

    setEditingTask(null);

    setApiState({
      loading: false,
      error: "",
      message: "Task updated successfully.",
    });
  }

  // DELETE TASK
  function deleteTask(id) {
    const confirmDelete = window.confirm(
      "Are you sure you want to delete this task?"
    );

    if (!confirmDelete) return;

    setTasks((previous) =>
      previous.filter((task) => task.id !== id)
    );

    if (editingTask?.id === id) {
      setEditingTask(null);
    }

    setApiState({
      loading: false,
      error: "",
      message: "Task deleted successfully.",
    });
  }

  // EDIT TASK
  function editTask(task) {
    setEditingTask(task);
    navigate("tasks");
  }

  // CANCEL EDIT
  function cancelEdit() {
    setEditingTask(null);
  }

  // Import sample tasks
  async function importSampleTasks() {
    setApiState({
      loading: true,
      error: "",
      message: "",
    });

    const controller = new AbortController();

    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(
        "https://jsonplaceholder.typicode.com/todos?_limit=5",
        {
          method: "GET",
          headers: {
            Accept: "application/json",
          },
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error(
          `The sample service returned ${response.status}.`
        );
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("Unexpected response format.");
      }

      const imported = data
        .slice(0, 5)
        .filter(
          (item) =>
            Number.isInteger(item.id) &&
            typeof item.title === "string" &&
            typeof item.completed === "boolean"
        )
        .map((item) => ({
          id: `api-${item.id}-${Date.now()}`,
          title: item.title.slice(0, 50),
          description: "Imported sample task from JSONPlaceholder.",
          priority: "Low",
          status: item.completed ? "Completed" : "Pending",
        }));

      if (!imported.length) {
        throw new Error("No valid sample tasks were returned.");
      }

      setTasks((previous) => [...previous, ...imported]);

      setApiState({
        loading: false,
        error: "",
        message: `${imported.length} sample tasks imported.`,
      });
    } catch (error) {
      setApiState({
        loading: false,
        error:
          error.name === "AbortError"
            ? "Request timed out. Please try again."
            : error.message || "Unable to load sample tasks.",
        message: "",
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  // Task statistics
  const counts = useMemo(
    () => ({
      total: tasks.length,
      completed: tasks.filter(
        (task) => task.status === "Completed"
      ).length,
      progress: tasks.filter(
        (task) => task.status === "In Progress"
      ).length,
      pending: tasks.filter(
        (task) => task.status === "Pending"
      ).length,
    }),
    [tasks]
  );

  // Search and Display tasks
const filteredTasks = tasks.filter((task) =>
  `${task.title} ${task.description}`
    .toLowerCase()
    .includes(searchTerm.toLowerCase())
);

const shownTasks =
  activePage === "tasks"
    ? filteredTasks
    : activePage === "dashboard"
    ? filteredTasks.slice(-3).reverse()
    : [];

  return (
    <div className="app-shell">
      <Navbar
  searchTerm={searchTerm}
  onSearchChange={setSearchTerm}
/>

      <div className="dashboard-layout">
        <Sidebar
          activePage={activePage}
          onNavigate={navigate}
        />

        <main className="dashboard-content">

          {/* DASHBOARD PAGE */}
          {activePage === "dashboard" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">OVERVIEW</span>
                  <h1>Welcome back!</h1>
                  <p>
                    Here’s what’s happening in your workspace.
                  </p>
                </div>

                <button
                  className="primary-button"
                  onClick={() => {
                    setEditingTask(null);
                    navigate("tasks");
                  }}
                >
                  + New task
                </button>
              </div>

              <Stats counts={counts} />

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Recent tasks</h2>
                    <p>Your latest workspace activity</p>
                  </div>

                  <button
                    className="text-button"
                    onClick={() => navigate("tasks")}
                  >
                    View all
                  </button>
                </div>

                <TaskGrid
                tasks={filteredTasks}
                onEdit={editTask}
                onDelete={deleteTask}
               />
              </section>
            </>
          )}

          {/* TASKS PAGE */}
          {activePage === "tasks" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">WORKSPACE</span>
                  <h1>Tasks</h1>
                  <p>
                    Create, import and manage your work.
                  </p>
                </div>
              </div>

              <Stats counts={counts} />

              <div className="tasks-columns">
                <TaskForm
                  onTaskCreated={addTask}
                  editingTask={editingTask}
                  onTaskUpdated={updateTask}
                  onCancelEdit={cancelEdit}
                />

                <section className="panel import-panel">
                  <h2>External API</h2>

                  <p>
                    Import up to five demo tasks from JSONPlaceholder.
                  </p>

                  <button
                    className="secondary-button"
                    onClick={importSampleTasks}
                    disabled={apiState.loading}
                  >
                    {apiState.loading
                      ? "Loading…"
                      : "↓ Import sample tasks"}
                  </button>

                  <p className="api-note">
                    Read-only HTTPS request. No API key or personal
                    data is sent.
                  </p>

                  {apiState.error && (
                    <p className="error" role="alert">
                      {apiState.error}
                    </p>
                  )}

                  {apiState.message && (
                    <p className="success" role="status">
                      {apiState.message}
                    </p>
                  )}
                </section>
              </div>

              <section className="panel">
                <div className="panel-heading">
                  <h2>
                    All tasks{" "}
                    <span className="count-pill">
                      {counts.total}
                    </span>
                  </h2>
                </div>

                <TaskGrid
                  tasks={tasks}
                  onEdit={editTask}
                  onDelete={deleteTask}
                />
              </section>
            </>
          )}

          {/* ANALYTICS PAGE */}
          {activePage === "analytics" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">INSIGHTS</span>
                  <h1>Analytics</h1>
                  <p>
                    A live summary based on your workspace tasks.
                  </p>
                </div>
              </div>

              <Stats counts={counts} />

              <section className="panel">
                <h2>Task completion</h2>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${
                        counts.total
                          ? (counts.completed / counts.total) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>

                <div className="progress-caption">
                  <strong>
                    {counts.total
                      ? Math.round(
                          (counts.completed / counts.total) * 100
                        )
                      : 0}
                    % completed
                  </strong>

                  <span>
                    {counts.completed} of {counts.total} tasks
                  </span>
                </div>

                <div className="analytics-rows">
                  {[
                    ["Completed", counts.completed],
                    ["In Progress", counts.progress],
                    ["Pending", counts.pending],
                  ].map(([label, value]) => (
                    <div className="analytics-row" key={label}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* SETTINGS PAGE */}
          {activePage === "settings" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">PREFERENCES</span>
                  <h1>Settings</h1>
                  <p>
                    Manage your workspace experience.
                  </p>
                </div>
              </div>

              <section className="panel settings-panel">
                <h2>Workspace preferences</h2>

                <label className="setting-row">
                  <span>
                    <strong>Notifications</strong>
                    <small>
                      Enable workspace notification indicators.
                    </small>
                  </span>

                  <input
                    type="checkbox"
                    checked={!!settings.notifications}
                    onChange={(event) =>
                      setSettings((previous) => ({
                        ...previous,
                        notifications: event.target.checked,
                      }))
                    }
                  />
                </label>

                <label className="setting-row">
                  <span>
                    <strong>Compact view</strong>
                    <small>
                      Use reduced spacing across the workspace.
                    </small>
                  </span>

                  <input
                    type="checkbox"
                    checked={!!settings.compact}
                    onChange={(event) =>
                      setSettings((previous) => ({
                        ...previous,
                        compact: event.target.checked,
                      }))
                    }
                  />
                </label>

                <p className="api-note">
                  Preferences are stored locally in this browser.
                </p>
              </section>
            </>
          )}

        </main>
      </div>
    </div>
  );
}

// STATISTICS COMPONENT
function Stats({ counts }) {
  return (
    <div className="stats">
      <Stat value={counts.total} label="Total tasks" />
      <Stat value={counts.completed} label="Completed" />
      <Stat value={counts.progress} label="In progress" />
      <Stat value={counts.pending} label="Pending" />
    </div>
  );
}

function Stat({ value, label }) {
  return (
    <div className="stat-card">
      <span className="stat-label">{label}</span>
      <h2>{value}</h2>
    </div>
  );
}

// TASK GRID COMPONENT
function TaskGrid({ tasks, onEdit, onDelete }) {
  return tasks.length ? (
    <div className="task-list">
      {tasks.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  ) : (
    <div className="empty-state">
      <span>✦</span>
      <h3>No tasks yet</h3>
      <p>
        Create a task or import sample tasks to get started.
      </p>
    </div>
  );
}