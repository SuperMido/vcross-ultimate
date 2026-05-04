import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/auth";
import Login from "./routes/Login";
import JoinParty from "./routes/JoinParty";
import PartyRoom from "./routes/PartyRoom";
import AdminDashboard from "./routes/AdminDashboard";
import ChangePassword from "./routes/ChangePassword";
import { checkForUpdate, type UpdateInfo } from "./lib/updater";
import "./App.css";

function App() {
  const { profile, loading } = useAuth();
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    checkForUpdate().then((info) => { if (info.available) setUpdate(info); });
  }, []);

  if (loading) return <main className="container"><p>Loading…</p></main>;
  if (!profile) return <Login />;
  if (!profile.is_active) {
    return <main className="container"><h1>Account inactive</h1><p>Ask an admin to reactivate your account.</p></main>;
  }
  if (profile.must_change_password) return <ChangePassword />;

  return (
    <>
      {update && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0,
          background: "#1f6feb", color: "white", padding: "8px 16px",
          display: "flex", justifyContent: "space-between", alignItems: "center",
          zIndex: 1000, fontSize: 13,
        }}>
          <span>Update available: v{update.version}</span>
          <div style={{ display: "flex", gap: 8 }}>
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
      <Routes>
        <Route path="/" element={profile.role === "admin" ? <AdminDashboard /> : <JoinParty />} />
        <Route path="/party/:partyId" element={<PartyRoom />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/change-password" element={<ChangePassword />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default App;
