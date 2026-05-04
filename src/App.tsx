import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/auth";
import Login from "./routes/Login";
import JoinParty from "./routes/JoinParty";
import PartyRoom from "./routes/PartyRoom";
import AdminDashboard from "./routes/AdminDashboard";
import ChangePassword from "./routes/ChangePassword";
import "./App.css";

function App() {
  const { profile, loading } = useAuth();

  if (loading) return <main className="container"><p>Loading…</p></main>;
  if (!profile) return <Login />;
  if (!profile.is_active) {
    return <main className="container"><h1>Account inactive</h1><p>Ask an admin to reactivate your account.</p></main>;
  }
  if (profile.must_change_password) return <ChangePassword />;

  return (
    <Routes>
      <Route path="/" element={profile.role === "admin" ? <AdminDashboard /> : <JoinParty />} />
      <Route path="/party/:partyId" element={<PartyRoom />} />
      <Route path="/admin" element={<AdminDashboard />} />
      <Route path="/change-password" element={<ChangePassword />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
