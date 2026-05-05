import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/auth";
import Login from "./routes/Login";
import JoinParty from "./routes/JoinParty";
import PartyRoom from "./routes/PartyRoom";
import AdminDashboard from "./routes/AdminDashboard";
import ChangePassword from "./routes/ChangePassword";
import { checkForUpdate, type UpdateInfo } from "./lib/updater";
import { getVersion } from "@tauri-apps/api/app";
import "./App.css";

function App() {
  const { profile, loading } = useAuth();
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [installing, setInstalling] = useState(false);
  const [version, setVersion] = useState("");
  const [updateMsg, setUpdateMsg] = useState("");
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    getVersion().then(setVersion);
    checkForUpdate().then((info) => { if (info.available) setUpdate(info); });
  }, []);

  const manualCheck = async () => {
    setChecking(true);
    setUpdateMsg("Checking…");
    try {
      const info = await checkForUpdate();
      if (!info.available) {
        setUpdateMsg("Up to date ✓");
        setTimeout(() => setUpdateMsg(""), 3000);
      } else {
        setUpdate(info);
        setUpdateMsg("");
      }
    } finally {
      setChecking(false);
    }
  };

  if (loading) {
    return (
      <div className="loading">
        <div className="loading-spinner" />
      </div>
    );
  }

  if (!profile) return <Login />;

  if (!profile.is_active) {
    return (
      <main className="container container--center">
        <div className="card text-center fade-in">
          <h1>Account Inactive</h1>
          <p>Ask an admin to reactivate your account.</p>
        </div>
      </main>
    );
  }

  if (profile.must_change_password) return <ChangePassword />;

  return (
    <>
      {update && (
        <div className="update-banner">
          <span>🚀 Update available: v{update.version}</span>
          <div className="row gap-sm">
            <button
              onClick={async () => {
                setInstalling(true);
                try { await update.install(); } finally { setInstalling(false); }
              }}
              disabled={installing}
            >
              {installing ? "Installing…" : "Install + restart"}
            </button>
            <button onClick={() => setUpdate(null)}>Later</button>
          </div>
        </div>
      )}

      {/* Global version + update check — visible on all screens */}
      <div style={{
        position: "fixed", bottom: 12, right: 14,
        display: "flex", alignItems: "center", gap: 8,
        zIndex: 9999, fontSize: "0.75rem",
      }}>
        {updateMsg && <span className="muted">{updateMsg}</span>}
        <button
          className="btn-sm"
          onClick={manualCheck}
          disabled={checking}
          style={{ opacity: 0.7, fontSize: "0.72rem", padding: "3px 8px" }}
        >
          {checking ? "…" : `v${version} ↑`}
        </button>
      </div>

      <Routes>
        <Route path="/" element={<JoinParty />} />
        <Route path="/party/:partyId" element={<PartyRoom />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/change-password" element={<ChangePassword />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default App;
