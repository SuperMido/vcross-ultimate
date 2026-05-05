import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";

export default function ChangePassword() {
  const { profile, updateProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw.length < 4) return setError("Password must be at least 4 characters.");
    if (pw !== confirm) return setError("Passwords don't match.");
    if (!profile) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("change_password", {
        p_user_id: profile.id,
        p_new_password: pw,
      });
      if (error) throw error;
      updateProfile({ must_change_password: false });
      setDone(true);
      setTimeout(() => navigate("/"), 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change password");
    } finally {
      setBusy(false);
    }
  };

  const forced = profile?.must_change_password;

  return (
    <main className="container container--center">
      <div className="card fade-in">
        <div className="space-between mb-md">
          <h2>Change Password</h2>
          <button onClick={signOut} className="btn-sm btn-danger">Sign out</button>
        </div>

        {forced && (
          <p className="muted mb-md">
            You need to set a new password before continuing.
          </p>
        )}

        <form onSubmit={submit} className="stack">
          <input
            type="password"
            placeholder="New password (min 4)"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            required
            autoFocus
          />
          <input
            type="password"
            placeholder="Confirm new password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
          <div className="row gap-sm">
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? "Saving…" : "Save Password"}
            </button>
            {!forced && <button type="button" onClick={() => navigate(-1)}>Cancel</button>}
          </div>
          {error && <p className="error-text">{error}</p>}
          {done && <p className="success-text">✓ Password updated successfully.</p>}
        </form>
      </div>
    </main>
  );
}
