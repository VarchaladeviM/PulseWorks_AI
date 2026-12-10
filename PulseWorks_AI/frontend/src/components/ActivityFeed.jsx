import { useEffect, useState } from "react";
import { API_URL } from "../utils/config";

function ActivityFeed({ socket, connected }) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadActivities() {
      try {
        const response = await fetch(`${API_URL}/activities`, {
          credentials: "include",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Unable to load activities");
        }

        if (active) {
          setActivities(result.data || []);
        }
      } catch (err) {
        if (active) {
          setError(err.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadActivities();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!socket) return;

    function handleNewActivity(activity) {
      setActivities((previous) =>
        [
          activity,
          ...previous.filter((item) => item._id !== activity._id),
        ].slice(0, 30)
      );
    }

    socket.on("activity:new", handleNewActivity);

    return () => {
      socket.off("activity:new", handleNewActivity);
    };
  }, [socket]);

  function formatDate(date) {
    return new Date(date).toLocaleString();
  }

  return (
    <div className="activity-card">
      <div className="live-card-header">
        <h2>Live Workspace Activity</h2>
        <span className={connected ? "chat-online" : "chat-offline"}>
          {connected ? "Live" : "Offline"}
        </span>
      </div>

      {loading && <p>Loading activities...</p>}

      {error && <p className="error">{error}</p>}

      {!loading && !error && activities.length === 0 && (
        <p className="empty-live-state">No recent activities.</p>
      )}

      <div className="activity-list">
        {activities.map((activity) => (
          <div className="activity-item" key={activity._id}>
            <div className="activity-details">
              <strong>{activity.user?.name || "User"}</strong>
              <p>{activity.description}</p>
              <small>{formatDate(activity.createdAt)}</small>
            </div>

            <span className={`activity-badge ${activity.action}`}>
              {activity.action}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default ActivityFeed;
