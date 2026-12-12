import { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { Sparkles } from "lucide-react";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import TaskCard from "../components/TaskCard";
import TaskForm from "../components/TaskForm";
import ActivityFeed from "../components/ActivityFeed";
import WorkspaceChat from "../components/WorkspaceChat";
import DocumentQA from "../components/DocumentQA";
import { API_URL, SOCKET_URL } from "../utils/config";

function TaskGrid({
  items,
  onEdit,
  onDelete,
  onSummarize,
  summarizingId,
  onUploadAttachment,
  onDeleteAttachment,
  uploadingId,
  onAskDocuments,
}) {
  if (!items.length) {
    return <p className="empty-state">No tasks found.</p>;
  }

  return (
    <div className="task-grid">
      {items.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          onEdit={onEdit}
          onDelete={onDelete}
          onSummarize={onSummarize}
          summarizingId={summarizingId}
          onUploadAttachment={onUploadAttachment}
          onDeleteAttachment={onDeleteAttachment}
          uploadingId={uploadingId}
          onAskDocuments={onAskDocuments}
        />
      ))}
    </div>
  );
}

function Dashboard({ user, onLogout }) {
  const [tasks, setTasks] = useState([]);
  const [activePage, setActivePage] = useState("dashboard");
  const [searchTerm, setSearchTerm] = useState("");
  const [editingTask, setEditingTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [summarizingId, setSummarizingId] = useState(null);
  const [uploadingId, setUploadingId] = useState(null);
  const [qaTaskId, setQaTaskId] = useState("");
  const [vectorRefreshKey, setVectorRefreshKey] = useState(0);
  const [workspaceSummary, setWorkspaceSummary] = useState("");
  const [digestLoading, setDigestLoading] = useState(false);

  const [socket] = useState(() =>
    io(SOCKET_URL, {
      withCredentials: true,
      autoConnect: false,
    })
  );
  const [socketConnected, setSocketConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const [settings, setSettings] = useState(() => {
    try {
      return (
        JSON.parse(localStorage.getItem("pulseworks-settings")) || {
          compactMode: false,
        }
      );
    } catch {
      return { compactMode: false };
    }
  });

  function mapTask(task) {
    return {
      ...task,
      id: task._id,
    };
  }

  async function request(url, options = {}) {
    const response = await fetch(API_URL + url, {
      ...options,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Request failed");
    }

    return result;
  }

  useEffect(() => {
    let active = true;

    async function fetchInitialTasks() {
      try {
        const result = await request("/tasks");
        if (active) {
          setTasks((result.data || []).map(mapTask));
        }
      } catch (error) {
        if (active) {
          setApiError(error.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchInitialTasks();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleConnect() {
      setSocketConnected(true);
    }

    function handleDisconnect() {
      setSocketConnected(false);
    }

    function handleOnlineUsers(users) {
      setOnlineUsers(users || []);
    }

    function handleNotification(notification) {
      setNotifications((previous) => [
        { ...notification, read: false },
        ...previous.slice(0, 24),
      ]);
    }

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("workspace:users", handleOnlineUsers);
    socket.on("notification:new", handleNotification);
    socket.connect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("workspace:users", handleOnlineUsers);
      socket.off("notification:new", handleNotification);
      socket.disconnect();
    };
  }, [socket]);

  useEffect(() => {
    localStorage.setItem("pulseworks-settings", JSON.stringify(settings));

    document.body.classList.toggle("compact-mode", settings.compactMode);

    return () => {
      document.body.classList.remove("compact-mode");
    };
  }, [settings]);

  useEffect(() => {
    function handleHashChange() {
      const page = window.location.hash.replace("#", "");

      if (["dashboard", "tasks", "analytics", "settings"].includes(page)) {
        setActivePage(page);
      }
    }

    window.addEventListener("hashchange", handleHashChange);

    return () => {
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, []);

  function navigate(page) {
    setActivePage(page);
    window.location.hash = page;
  }

  async function addTask(task) {
    try {
      setApiError("");

      const result = await request("/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: task.title,
          description: task.description,
          aiSummary: task.aiSummary || "",
          priority: task.priority,
          status: task.status,
        }),
      });

      setTasks((previous) => [mapTask(result.data), ...previous]);

      setActivePage("tasks");
      return true;
    } catch (error) {
      setApiError(error.message);
      return false;
    }
  }

  async function updateTask(updatedTask) {
    try {
      setApiError("");

      const result = await request("/tasks/" + editingTask.id, {
        method: "PUT",
        body: JSON.stringify({
          title: updatedTask.title,
          description: updatedTask.description,
          aiSummary: updatedTask.aiSummary || "",
          priority: updatedTask.priority,
          status: updatedTask.status,
        }),
      });

      setTasks((previous) =>
        previous.map((task) =>
          task.id === editingTask.id ? mapTask(result.data) : task
        )
      );

      setEditingTask(null);
      return true;
    } catch (error) {
      setApiError(error.message);
      return false;
    }
  }

  async function deleteTask(id) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this task?"
    );

    if (!confirmed) return;

    try {
      setApiError("");

      await request("/tasks/" + id, {
        method: "DELETE",
      });

      setTasks((previous) => previous.filter((task) => task.id !== id));
    } catch (error) {
      setApiError(error.message);
    }
  }

  async function summarizeTaskCard(task) {
    try {
      setApiError("");
      setSummarizingId(task.id);

      const result = await request(`/ai/summarize-task/${task.id}`, {
        method: "POST",
        body: JSON.stringify({ save: true }),
      });

      const updated = result.data
        ? mapTask(result.data)
        : { ...task, aiSummary: result.summary };

      setTasks((previous) =>
        previous.map((item) => (item.id === task.id ? updated : item))
      );
    } catch (error) {
      setApiError(error.message);
    } finally {
      setSummarizingId(null);
    }
  }

  async function uploadTaskAttachment(taskId, file) {
    try {
      setApiError("");
      setUploadingId(taskId);

      const formData = new FormData();
      formData.append("attachment", file);

      const response = await fetch(`${API_URL}/tasks/${taskId}/attachments`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Attachment upload failed");
      }

      const newAttachment = result.data?.attachment;
      if (newAttachment) {
        setTasks((previous) =>
          previous.map((item) =>
            item.id === taskId
              ? { ...item, attachments: [...(item.attachments || []), newAttachment] }
              : item
          )
        );
        setVectorRefreshKey((k) => k + 1);
      }
    } catch (error) {
      setApiError(error.message);
    } finally {
      setUploadingId(null);
    }
  }

  async function deleteTaskAttachment(taskId, attachmentId) {
    try {
      setApiError("");

      const result = await request(
        `/tasks/${taskId}/attachments/${attachmentId}`,
        { method: "DELETE" }
      );

      setTasks((previous) =>
        previous.map((item) =>
          item.id === taskId ? mapTask(result.data) : item
        )
      );
      setVectorRefreshKey((k) => k + 1);
    } catch (error) {
      setApiError(error.message);
    }
  }

  function handleAskDocumentsForTask(taskId) {
    setQaTaskId(taskId);
    navigate("tasks");
    setTimeout(() => {
      document
        .getElementById("document-qa-panel")
        ?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  }

  async function generateWorkspaceDigest() {
    try {
      setApiError("");
      setDigestLoading(true);

      const result = await request("/ai/summarize-workspace", {
        method: "POST",
      });

      setWorkspaceSummary(result.summary || "");
    } catch (error) {
      setApiError(error.message);
    } finally {
      setDigestLoading(false);
    }
  }

  function editTask(task) {
    setEditingTask(task);
    navigate("tasks");
  }

  function cancelEdit() {
    setEditingTask(null);
  }

  async function importSampleTasks() {
    try {
      setApiError("");

      const response = await fetch(
        "https://jsonplaceholder.typicode.com/todos?_limit=5"
      );

      if (!response.ok) {
        throw new Error("Unable to load sample tasks");
      }

      const sampleTasks = await response.json();

      const importedTasks = [];

      for (const task of sampleTasks) {
        const result = await request("/tasks", {
          method: "POST",
          body: JSON.stringify({
            title: task.title.slice(0, 50),
            description:
              "Sample task imported from JSONPlaceholder. Task number " +
              task.id +
              ".",
            priority: "Medium",
            status: task.completed ? "Completed" : "Pending",
          }),
        });

        importedTasks.push(mapTask(result.data));
      }

      setTasks((previous) => [...importedTasks, ...previous]);
    } catch (error) {
      setApiError(error.message);
    }
  }

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) =>
      (
        task.title +
        " " +
        task.description +
        " " +
        (task.aiSummary || "") +
        " " +
        task.status +
        " " +
        task.priority
      )
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
    );
  }, [tasks, searchTerm]);

  const completedTasks = tasks.filter(
    (task) => task.status === "Completed"
  ).length;

  const pendingTasks = tasks.filter(
    (task) => task.status === "Pending"
  ).length;

  const progressTasks = tasks.filter(
    (task) => task.status === "In Progress"
  ).length;

  const completionRate = tasks.length
    ? Math.round((completedTasks / tasks.length) * 100)
    : 0;

  const unreadCount = notifications.filter((item) => !item.read).length;

  function markAllNotificationsRead() {
    setNotifications((previous) =>
      previous.map((item) => ({ ...item, read: true }))
    );
  }

  function clearNotifications() {
    setNotifications([]);
  }

  return (
    <div className="workspace">
      <Navbar
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        user={user}
        onLogout={onLogout}
        notifications={notifications}
        unreadCount={unreadCount}
        onMarkAllRead={markAllNotificationsRead}
        onClearNotifications={clearNotifications}
      />

      <div className="dashboard-layout">
        <Sidebar activePage={activePage} onNavigate={navigate} />

        <main className="dashboard-content">
          {apiError && (
            <div className="error-banner">
              <span>{apiError}</span>
              <button type="button" onClick={() => setApiError("")}>
                ×
              </button>
            </div>
          )}

          {activePage === "dashboard" && (
            <section className="page-section">
              <div className="page-heading">
                <div>
                  <h1>Welcome, {user?.name || "User"}!</h1>
                  <p>Here is your workspace overview.</p>
                </div>

                <div className="heading-actions">
                  <button
                    type="button"
                    className="ai-button"
                    onClick={generateWorkspaceDigest}
                    disabled={digestLoading || tasks.length === 0}
                  >
                    <Sparkles size={16} />
                    {digestLoading ? "Summarizing..." : "AI Workspace Digest"}
                  </button>

                  <button
                    type="button"
                    className="create-button"
                    onClick={() => navigate("tasks")}
                  >
                    + Create Task
                  </button>
                </div>
              </div>

              {workspaceSummary && (
                <div className="ai-digest-card">
                  <div className="ai-summary-header">
                    <span>
                      <Sparkles size={15} /> AI Workspace Task Digest
                    </span>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setWorkspaceSummary("")}
                    >
                      Dismiss
                    </button>
                  </div>
                  <p className="ai-summary-text">{workspaceSummary}</p>
                </div>
              )}

              <div className="stats-grid">
                <div className="stat-card">
                  <h3>Total Tasks</h3>
                  <h2>{tasks.length}</h2>
                </div>

                <div className="stat-card">
                  <h3>Pending</h3>
                  <h2>{pendingTasks}</h2>
                </div>

                <div className="stat-card">
                  <h3>In Progress</h3>
                  <h2>{progressTasks}</h2>
                </div>

                <div className="stat-card">
                  <h3>Completed</h3>
                  <h2>{completedTasks}</h2>
                </div>
              </div>

              <div className="section-heading">
                <h2>Recent Tasks</h2>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => navigate("tasks")}
                >
                  View All
                </button>
              </div>

              {loading ? (
                <p>Loading tasks...</p>
              ) : (
                <TaskGrid
                  items={tasks.slice(0, 4)}
                  onEdit={editTask}
                  onDelete={deleteTask}
                  onSummarize={summarizeTaskCard}
                  summarizingId={summarizingId}
                  onUploadAttachment={uploadTaskAttachment}
                  onDeleteAttachment={deleteTaskAttachment}
                  uploadingId={uploadingId}
                  onAskDocuments={handleAskDocumentsForTask}
                />
              )}

              <div className="workspace-live-section">
                <ActivityFeed socket={socket} connected={socketConnected} />
                <WorkspaceChat
                  socket={socket}
                  connected={socketConnected}
                  onlineUsers={onlineUsers}
                  currentUser={user}
                />
              </div>
            </section>
          )}

          {activePage === "tasks" && (
            <section className="page-section">
              <div className="page-heading">
                <div>
                  <h1>Task Management</h1>
                  <p>Create, update, and AI-summarize your tasks.</p>
                </div>
              </div>

              <TaskForm
                key={editingTask?.id || "new"}
                onTaskCreated={addTask}
                editingTask={editingTask}
                onTaskUpdated={updateTask}
                onCancelEdit={cancelEdit}
              />

              <div className="section-heading">
                <h2>All Tasks ({filteredTasks.length})</h2>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={importSampleTasks}
                >
                  Import Sample Tasks
                </button>
              </div>

              {loading ? (
                <p>Loading tasks...</p>
              ) : (
                <TaskGrid
                  items={filteredTasks}
                  onEdit={editTask}
                  onDelete={deleteTask}
                  onSummarize={summarizeTaskCard}
                  summarizingId={summarizingId}
                  onUploadAttachment={uploadTaskAttachment}
                  onDeleteAttachment={deleteTaskAttachment}
                  uploadingId={uploadingId}
                  onAskDocuments={handleAskDocumentsForTask}
                />
              )}

              <DocumentQA
                tasks={tasks}
                selectedTaskId={qaTaskId}
                onSelectTaskId={setQaTaskId}
                refreshKey={vectorRefreshKey}
              />
            </section>
          )}

          {activePage === "analytics" && (
            <section className="page-section">
              <h1>Analytics</h1>
              <p>Track your task completion and progress.</p>

              <div className="stats-grid">
                <div className="stat-card">
                  <h3>Total Tasks</h3>
                  <h2>{tasks.length}</h2>
                </div>

                <div className="stat-card">
                  <h3>Completed</h3>
                  <h2>{completedTasks}</h2>
                </div>

                <div className="stat-card">
                  <h3>Pending</h3>
                  <h2>{pendingTasks}</h2>
                </div>

                <div className="stat-card">
                  <h3>Completion Rate</h3>
                  <h2>{completionRate}%</h2>
                </div>
              </div>

              <div className="analytics-card">
                <h2>Task Completion</h2>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: completionRate + "%",
                    }}
                  />
                </div>

                <p>{completionRate}% of your tasks are completed.</p>
              </div>
            </section>
          )}

          {activePage === "settings" && (
            <section className="page-section">
              <h1>Settings</h1>
              <p>Manage your workspace preferences.</p>

              <div className="settings-card">
                <h3>Compact Mode</h3>

                <label>
                  <input
                    type="checkbox"
                    checked={settings.compactMode}
                    onChange={(event) =>
                      setSettings((previous) => ({
                        ...previous,
                        compactMode: event.target.checked,
                      }))
                    }
                  />
                  Enable compact layout
                </label>
              </div>

              <div className="settings-card">
                <h3>Account</h3>
                <p>Name: {user?.name}</p>
                <p>Email: {user?.email}</p>
                <p>Role: {user?.role}</p>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

export default Dashboard;
