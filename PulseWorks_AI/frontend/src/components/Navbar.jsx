import { Bell, Search, User } from "lucide-react";

function Navbar({ searchTerm, onSearchChange }) {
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

        <Bell size={20} />

        <div className="profile">
          <User size={20} />
          <span>Varchala</span>
        </div>
      </div>
    </nav>
  );
}

export default Navbar;