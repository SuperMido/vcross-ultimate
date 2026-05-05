import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";

export default function JoinParty() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      const { data: party, error: pErr } = await supabase
        .from("parties")
        .select("id, default_hotkey")
        .eq("code", code.trim().toUpperCase())
        .single();
      if (pErr || !party) throw new Error("Party not found");

      const { error: jErr } = await supabase
        .from("party_members")
        .upsert(
          { party_id: party.id, user_id: profile.id, hotkey: party.default_hotkey },
          { onConflict: "party_id,user_id", ignoreDuplicates: true },
        );
      if (jErr) throw jErr;

      navigate(`/party/${party.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join party");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container">
      <div className="topbar fade-in">
        <h2>
          Hi, {profile?.username} 👋
          {profile?.role === "admin" && <span className="badge">Admin</span>}
        </h2>
        <div className="row gap-sm">
          {profile?.role === "admin" && (
            <Link to="/admin">
              <button type="button" className="btn-sm btn-primary">Admin Panel</button>
            </Link>
          )}
          <Link to="/change-password">
            <button type="button" className="btn-sm">Change password</button>
          </Link>
          <button onClick={signOut} className="btn-sm btn-danger">Sign out</button>
        </div>
      </div>

      <div className="card fade-in text-center">
        <h1>Join a Party</h1>
        <p className="muted mt-sm mb-md">Enter the party code to join your team</p>
        <form onSubmit={join} className="stack">
          <input
            placeholder="PARTY CODE"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            style={{ textTransform: "uppercase", textAlign: "center", letterSpacing: "0.1em", fontSize: "1.1rem" }}
            autoFocus
            required
          />
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? "Joining…" : "Join Party"}
          </button>
        </form>
        {error && <p className="error-text">{error}</p>}
      </div>
    </main>
  );
}
