import { useEffect, useRef, useState } from "react";
import { API_URL } from "../utils/config";

function WorkspaceChat({ socket, connected, onlineUsers = [], currentUser }) {
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const messagesEndRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadMessages() {
      try {
        const response = await fetch(`${API_URL}/messages`, {
          credentials: "include",
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Unable to load messages");
        }

        if (active) {
          setMessages(result.data || []);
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

    loadMessages();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!socket) return;

    function handleIncomingMessage(newMessage) {
      setMessages((previous) => {
        if (
          newMessage?._id &&
          previous.some((item) => item._id === newMessage._id)
        ) {
          return previous;
        }
        return [...previous, newMessage].slice(-100);
      });
    }

    function handleChatError(err) {
      setError(err?.message || "Chat error");
    }

    socket.on("chat:message", handleIncomingMessage);
    socket.on("chat:error", handleChatError);

    return () => {
      socket.off("chat:message", handleIncomingMessage);
      socket.off("chat:error", handleChatError);
    };
  }, [socket]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function sendMessage(event) {
    event.preventDefault();
    setError("");

    const content = message.trim();

    if (!content || !socket?.connected) return;

    socket.emit("chat:send", { content });
    setMessage("");
  }

  return (
    <div className="workspace-chat">
      <div className="live-card-header">
        <h2>Workspace Chat</h2>
        <span className={connected ? "chat-online" : "chat-offline"}>
          {connected ? `Connected (${onlineUsers.length || 1} online)` : "Disconnected"}
        </span>
      </div>

      {onlineUsers.length > 0 && (
        <div className="online-users">
          {onlineUsers.map((onlineUser) => (
            <span className="online-pill" key={onlineUser._id}>
              {onlineUser.name}
            </span>
          ))}
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <div className="chat-messages">
        {loading && <p>Loading messages...</p>}

        {!loading &&
          messages.map((item, index) => {
            const isSelf =
              currentUser?._id && item.sender?._id === currentUser._id;

            return (
              <div
                className={`chat-message ${isSelf ? "self" : ""}`}
                key={item._id || index}
              >
                <div className="chat-message-meta">
                  <strong>{item.sender?.name || "User"}</strong>
                  <small>
                    {item.createdAt
                      ? new Date(item.createdAt).toLocaleTimeString()
                      : ""}
                  </small>
                </div>
                <p>{item.content}</p>
              </div>
            );
          })}

        {!loading && messages.length === 0 && (
          <p className="empty-live-state">No messages yet.</p>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={sendMessage} className="chat-form">
        <input
          type="text"
          placeholder="Type a message..."
          value={message}
          maxLength={1000}
          onChange={(event) => setMessage(event.target.value)}
        />

        <button type="submit" disabled={!connected || !message.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}

export default WorkspaceChat;
