
import { ShieldCheck } from "lucide-react";

function SystemBanner() {
  const appName = import.meta.env.VITE_APP_NAME;
  const version = import.meta.env.VITE_APP_VERSION;
  const environment = import.meta.env.VITE_APP_ENV;

  return (
    <div className="system-banner">
      <div>
        <h2>{appName}</h2>
        <p>Version {version}</p>
      </div>

      <div className="system-info">
        <span>
          <ShieldCheck size={16} />
          System Online
        </span>
        <span>{environment}</span>
      </div>
    </div>
  );
}

export default SystemBanner;