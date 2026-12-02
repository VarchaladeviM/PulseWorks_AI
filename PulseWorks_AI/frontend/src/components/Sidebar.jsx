import { LayoutDashboard, CheckSquare, BarChart3, Settings } from "lucide-react";

const items = [
  { id: "dashboard", name: "Dashboard", icon: LayoutDashboard },
  { id: "tasks", name: "Tasks", icon: CheckSquare },
  { id: "analytics", name: "Analytics", icon: BarChart3 },
  { id: "settings", name: "Settings", icon: Settings },
];

export default function Sidebar({ activePage, onNavigate }) {
  return <aside className="sidebar">
    <h3>WORKSPACE</h3>
    {items.map(({ id, name, icon: Icon }) => (
      <button type="button" key={id} className={`side-link ${activePage === id ? "active" : ""}`}
        onClick={() => onNavigate(id)} aria-current={activePage === id ? "page" : undefined}>
        <Icon size={18} /> {name}
      </button>
    ))}
  </aside>;
}
