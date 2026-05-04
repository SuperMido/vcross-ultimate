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
        .select("id")
        .eq("code", code.trim().toUpperCase())
        .single();
      if (pErr || !party) throw new Error("Party not found");

      const { error: jErr } = await supabase
        .from("party_members")
        .upsert(
          { party_id: party.id, user_id: profile.id },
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
      <header style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
        <h2>Hi, {profile?.username}</h2>
        <div className="row" style={{ gap: 8 }}>
          <Link to="/change-password"><button type="button">Change password</button></Link>
          <button onClick={signOut}>Sign out</button>
        </div>
      </header>
      <h1>Join a party</h1>
      <form onSubmit={join} className="row" style={{ gap: 8 }}>
        <input
          placeholder="PARTY CODE"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          style={{ textTransform: "uppercase" }}
          required
        />
        <button type="submit" disabled={busy}>{busy ? "Joining…" : "Join"}</button>
      </form>
      {error && <p style={{ color: "salmon" }}>{error}</p>}
    </main>
  );
}
