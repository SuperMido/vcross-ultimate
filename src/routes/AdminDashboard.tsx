import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import type { Party, PartyMember, Profile } from "../lib/database.types";

type MemberWithName = PartyMember & { username: string };
type PartyWithMembers = Party & { members: MemberWithName[] };

const randomCode = () =>
  Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

export default function AdminDashboard() {
  const { profile, signOut } = useAuth();
  const [parties, setParties] = useState<PartyWithMembers[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [partyName, setPartyName] = useState("");
  const [newUser, setNewUser] = useState({ username: "", password: "", role: "user" as "user" | "admin" });
  const [creatingUser, setCreatingUser] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    const [{ data: ps }, { data: us }, { data: ms }, { data: profs }] = await Promise.all([
      supabase.from("parties").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("*").order("username"),
      supabase.from("party_members").select("*"),
      supabase.from("profiles").select("id, username"),
    ]);

    const nameMap: Record<string, string> = {};
    for (const p of profs ?? []) nameMap[p.id] = p.username;

    const partiesWithMembers: PartyWithMembers[] = (ps ?? []).map((p) => ({
      ...p,
      members: (ms ?? [])
        .filter((m) => m.party_id === p.id)
        .sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
        .map((m) => ({ ...m, username: nameMap[m.user_id] ?? "???" })),
    }));

    setParties(partiesWithMembers);
    setUsers(us ?? []);
  };

  useEffect(() => { loadAll(); }, []);

  const createParty = async () => {
    if (!profile) return;
    const { error } = await supabase.from("parties").insert({
      code: randomCode(),
      name: partyName || null,
      created_by: profile.id,
    });
    if (error) setError(error.message);
    setPartyName("");
    loadAll();
  };

  const updateParty = async (id: string, patch: Partial<Party>) => {
    const { error } = await supabase.from("parties").update(patch).eq("id", id);
    if (error) setError(error.message);
    loadAll();
  };

  const removeMember = async (memberId: string) => {
    const { error } = await supabase.from("party_members").delete().eq("id", memberId);
    if (error) setError(error.message);
    else loadAll();
  };

  const updateMemberPosition = async (memberId: string, position: number | null) => {
    const { error } = await supabase.from("party_members").update({ position }).eq("id", memberId);
    if (error) setError(error.message);
    else loadAll();
  };

  const updateUser = async (id: string, patch: Partial<Profile>) => {
    const { error } = await supabase.from("profiles").update(patch).eq("id", id);
    if (error) setError(error.message);
    loadAll();
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatingUser(true);
    try {
      const { error } = await supabase.rpc("create_user", {
        p_username: newUser.username,
        p_password: newUser.password,
        p_role: newUser.role,
      });
      if (error) throw error;
      setNewUser({ username: "", password: "", role: "user" });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user");
    } finally {
      setCreatingUser(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  return (
    <main className="container">
      <div className="topbar fade-in">
        <h2>Admin · {profile?.username}</h2>
        <div className="row gap-sm">
          <Link to="/"><button type="button" className="btn-sm">← Party</button></Link>
          <Link to="/change-password"><button type="button" className="btn-sm">Password</button></Link>
          <button onClick={signOut} className="btn-sm btn-danger">Sign out</button>
        </div>
      </div>

      {/* Parties Section */}
      <div className="section fade-in">
        <h3>Parties</h3>
        <div className="row gap-sm" style={{ marginBottom: 16 }}>
          <input
            placeholder="Party name (optional)"
            value={partyName}
            onChange={(e) => setPartyName(e.target.value)}
            style={{ maxWidth: 220 }}
          />
          <button className="btn-primary btn-sm" onClick={createParty}>+ Create party</button>
        </div>

        {parties.map((p) => (
          <div key={p.id} className="list-item">
            <div className="space-between">
              <div>
                <strong>{p.code}</strong>
                {p.name && <span className="meta"> — {p.name}</span>}
              </div>
            </div>
            <div className="row gap-sm">
              <label className="row gap-sm" style={{ fontSize: "0.85rem" }}>
                Cooldown:
                <input
                  type="number"
                  min={5}
                  defaultValue={p.cooldown_seconds}
                  onBlur={(e) => updateParty(p.id, { cooldown_seconds: Number(e.target.value) })}
                  style={{ width: 70 }}
                />
                <span className="muted">sec</span>
              </label>
              <label className="row gap-sm" style={{ fontSize: "0.85rem" }}>
                Default key:
                <input
                  defaultValue={p.default_hotkey}
                  onBlur={(e) => {
                    const val = e.target.value.trim().toUpperCase() || "Z";
                    updateParty(p.id, { default_hotkey: val });
                  }}
                  style={{ width: 50, textAlign: "center", textTransform: "uppercase" }}
                />
              </label>
            </div>
            {/* Member list */}
            {p.members.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                {p.members.map((m) => (
                  <div key={m.id} style={{
                    display: "flex", alignItems: "center", gap: 8,
                    padding: "6px 10px", borderRadius: 8, fontSize: "0.82rem",
                    background: m.detection_enabled ? "rgba(52,211,153,0.08)" : "rgba(255,255,255,0.04)",
                    border: `1px solid ${m.detection_enabled ? "rgba(52,211,153,0.25)" : "rgba(255,255,255,0.08)"}`,
                  }}>
                    {/* Position input */}
                    <input
                      type="number"
                      min={1}
                      max={9}
                      defaultValue={m.position ?? ""}
                      placeholder="–"
                      onBlur={(e) => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        updateMemberPosition(m.id, val);
                      }}
                      title="Position"
                      style={{
                        width: 36, height: 28, textAlign: "center", padding: "0 4px",
                        borderRadius: 6, fontSize: "0.82rem", fontWeight: 700,
                        background: m.position ? "rgba(99,102,241,0.2)" : "rgba(255,255,255,0.06)",
                        border: `1px solid ${m.position ? "var(--accent)" : "rgba(255,255,255,0.12)"}`,
                        color: "var(--text-primary)",
                      }}
                    />
                    <span style={{ flex: 1, color: "var(--text-primary)", fontWeight: 500 }}>{m.username}</span>
                    <span style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>[{m.hotkey}]</span>
                    {m.detection_enabled && <span style={{ color: "var(--success)", fontSize: "0.7rem" }}>● tracking</span>}
                    <button
                      className="btn-sm btn-danger"
                      style={{ padding: "2px 8px", fontSize: "0.75rem" }}
                      onClick={() => removeMember(m.id)}
                      title="Remove from party"
                    >✕</button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted" style={{ fontSize: "0.8rem", margin: "4px 0 0" }}>No members yet</p>
            )}
          </div>
        ))}
        {parties.length === 0 && <p className="muted text-center">No parties yet. Create one above.</p>}
      </div>

      {/* Users Section */}
      <div className="section fade-in">
        <h3>Users</h3>
        <form onSubmit={createUser} className="row gap-sm" style={{ marginBottom: 16, flexWrap: "wrap" }}>
          <input
            placeholder="Username"
            value={newUser.username}
            onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
            autoCapitalize="none"
            style={{ maxWidth: 160 }}
            required
          />
          <input
            type="password"
            placeholder="Password (min 6)"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            style={{ maxWidth: 160 }}
            required
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value as "user" | "admin" })}
            style={{ maxWidth: 100 }}
          >
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
          <button type="submit" className="btn-primary btn-sm" disabled={creatingUser}>
            {creatingUser ? "Creating…" : "+ Create user"}
          </button>
        </form>

        {users.map((u) => (
          <div key={u.id} className="list-item">
            <div className="space-between">
              <div>
                <strong>{u.username}</strong>
                <span className="meta"> — {u.role}</span>
                {!u.is_active && <span className="meta" style={{ color: "var(--danger)" }}> (inactive)</span>}
              </div>
              <div className="row gap-sm">
                <button
                  className={`btn-sm ${u.is_active ? "btn-danger" : "btn-success"}`}
                  onClick={() => updateUser(u.id, { is_active: !u.is_active })}
                >
                  {u.is_active ? "Deactivate" : "Activate"}
                </button>
                <button className="btn-sm" onClick={() => updateUser(u.id, { role: u.role === "admin" ? "user" : "admin" })}>
                  → {u.role === "admin" ? "User" : "Admin"}
                </button>
              </div>
            </div>
          </div>
        ))}
        {users.length === 0 && <p className="muted text-center">No users yet.</p>}
      </div>

      {error && <p className="error-text">{error}</p>}
    </main>
  );
}
