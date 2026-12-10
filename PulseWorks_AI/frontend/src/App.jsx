import { useEffect, useState } from "react";
import SystemBanner from "./components/SystemBanner";
import Dashboard from "./pages/Dashboard";
import { API_URL } from "./utils/config";

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
  });
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkLogin() {
      try {
        const response = await fetch(`${API_URL}/auth/me`, {
          credentials: "include",
        });

        const result = await response.json();

        if (active && response.ok) {
          setUser(result.data.user);
        }
      } catch {
        if (active) {
          setError("Unable to connect to server.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    checkLogin();

    return () => {
      active = false;
    };
  }, []);

  function handleChange(e) {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    try {
      const endpoint = isRegister ? "register" : "login";

      const response = await fetch(`${API_URL}/auth/${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Authentication failed");
      }

      setUser(result.data.user);
      setForm({ name: "", email: "", password: "" });
    } catch (error) {
      setError(error.message);
    }
  }

  async function handleLogout() {
    try {
      await fetch(`${API_URL}/auth/logout`, {
        method: "POST",
        credentials: "include",
      });

      setUser(null);
    } catch {
      setError("Unable to logout.");
    }
  }

  if (loading) {
    return <h2 style={{ textAlign: "center", marginTop: "100px" }}>
      Loading PulseWorks AI...
    </h2>;
  }

  if (user) {
    return (
      <>
        <SystemBanner />
        <Dashboard user={user} onLogout={handleLogout} />
      </>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h1>PulseWorks AI</h1>
        <p className="auth-subtitle">
          Secure Enterprise Workspace
        </p>

        <h2>{isRegister ? "Create Account" : "Welcome Back"}</h2>

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <div className="form-group">
              <label>Name</label>
              <input
                type="text"
                name="name"
                placeholder="Enter your name"
                value={form.name}
                onChange={handleChange}
                required
              />
            </div>
          )}

          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              name="email"
              placeholder="Enter your email"
              value={form.email}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              name="password"
              placeholder="Enter your password"
              value={form.password}
              onChange={handleChange}
              minLength={isRegister ? 8 : undefined}
              required
            />
          </div>

          {error && <p className="error">{error}</p>}

          <button type="submit" className="create-button auth-button">
            {isRegister ? "Register" : "Login"}
          </button>
        </form>

        <p className="auth-switch">
          {isRegister
            ? "Already have an account?"
            : "Don't have an account?"}

          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError("");
            }}
          >
            {isRegister ? "Login" : "Register"}
          </button>
        </p>
      </div>
    </div>
  );
}

export default App;