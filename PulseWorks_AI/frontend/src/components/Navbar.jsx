import { useState } from "react";
import { Bell, Search, User, LogOut, CheckCheck } from "lucide-react";

function Navbar({
  searchTerm,
  onSearchChange,
  user,
  onLogout,
  notifications = [],
  unreadCount = 0,
  onMarkAllRead,
  onClearNotifications,
}) {
  const [open, setOpen] = useState(false);

  function toggleDropdown() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && unreadCount > 0 && onMarkAllRead) {
      onMarkAllRead();
    }
  }

  return (
    <nav className="navbar">
      <h2>PulseWorks AI</h2>

      <div className="nav-right">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search tasks..."
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>

        <div className="notification-wrapper">
          <button
            type="button"
            className="notification-bell"
            onClick={toggleDropdown}
            aria-label="Workspace notifications"
            title="Notifications"
          >
            <Bell size={20} />
            {unreadCount > 0 && (
              <span className="notification-badge">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          {open && (
            <div className="notification-dropdown">
              <div className="notification-header">
                <strong>Notifications</strong>
                <div className="notification-actions">
                  {notifications.length > 0 && onClearNotifications && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={onClearNotifications}
                    >
                      <CheckCheck size={14} /> Clear
                    </button>
                  )}
                </div>
              </div>

              {notifications.length === 0 ? (
                <p className="notification-empty">No recent notifications.</p>
              ) : (
                <div className="notification-list">
                  {notifications.map((item, idx) => (
                    <div
                      className={`notification-item ${item.read ? "" : "unread"}`}
                      key={item.id || idx}
                    >
                      <div className="notification-title">
                        <span>{item.title}</span>
                        <small>
                          {item.createdAt
                            ? new Date(item.createdAt).toLocaleTimeString()
                            : ""}
                        </small>
                      </div>
                      <p>{item.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="profile">
          <User size={20} />
          <span>{user?.name || "User"}</span>
          <small>{user?.role || "Member"}</small>
        </div>

        <button
          type="button"
          className="logout-button"
          onClick={onLogout}
          title="Logout"
        >
          <LogOut size={18} />
          Logout
        </button>
      </div>
    </nav>
  );
}

export default Navbar;
