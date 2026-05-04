import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import type { Party, Profile } from "../lib/database.types";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { checkForUpdate } from "../lib/updater";
import { getVersion } from "@tauri-apps/api/app";

const randomCode = () =>
  Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

export default function AdminDashboard() {
  const { profile, signOut } = useAuth();
  const [parties, setParties] = useState<Party[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [partyName, setPartyName] = useState("");
  const [newUser, setNewUser] = useState({ username: "", password: "", role: "user" as "user" | "admin" });
  const [creatingUser, setCreatingUser] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    const [{ data: ps }, { data: us }] = await Promise.all([
      supabase.from("parties").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("*").order("username"),
    ]);
    setParties(ps ?? []);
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

  const showOverlay = async (party: Party) => {
    setError(null);
    try {
      const existing = await WebviewWindow.getByLabel("overlay");
      if (existing) await existing.close();

      const overlay = new WebviewWindow("overlay", {
        url: `index.html#/overlay?party=${party.id}&cd=${party.cooldown_seconds}`,
        title: `VCross Overlay · ${party.code}`,
        width: 480,
        height: 120,
        x: 40,
        y: 40,
        transparent: true,
        decorations: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        focus: false,
        shadow: false,
      });
      overlay.once("tauri://error", (e) => setError(`Overlay error: ${JSON.stringify(e.payload)}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open overlay");
    }
  };

  const hideOverlay = async () => {
    const existing = await WebviewWindow.getByLabel("overlay");
    if (existing) await existing.close();
  };

  const [version, setVersion] = useState<string>("");
  const [updateMsg, setUpdateMsg] = useState<string>("");
  useEffect(() => { getVersion().then(setVersion); }, []);

  const manualUpdateCheck = async () => {
    setUpdateMsg("Checking…");
    const info = await checkForUpdate();
    if (!info.available) {
      setUpdateMsg("You're on the latest version.");
      return;
    }
    setUpdateMsg(`Installing v${info.version}…`);
    await info.install();
  };

  return (
    <main className="container">
      <header style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
        <h2>Admin · {profile?.username} <span style={{ fontSize: 12, opacity: 0.6 }}>v{version}</span></h2>
        <div className="row" style={{ gap: 8, alignItems: "center" }}>
          <button type="button" onClick={manualUpdateCheck}>Check for update</button>
          {updateMsg && <span style={{ fontSize: 12, opacity: 0.7 }}>{updateMsg}</span>}
          <Link to="/change-password"><button type="button">Change password</button></Link>
          <button onClick={signOut}>Sign out</button>
        </div>
      </header>

      <section>
        <h3>Parties</h3>
        <div className="row" style={{ gap: 8 }}>
          <input placeholder="Party name (optional)" value={partyName} onChange={(e) => setPartyName(e.target.value)} />
          <button onClick={createParty}>Create party</button>
          <button onClick={hideOverlay}>Hide overlay</button>
        </div>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {parties.map((p) => (
            <li key={p.id} style={{ borderTop: "1px solid #333", padding: "8px 0" }}>
              <strong>{p.code}</strong> {p.name && `— ${p.name}`}
              <div className="row" style={{ gap: 8, marginTop: 4 }}>
                <label>
                  Cooldown (s):{" "}
                  <input
                    type="number"
                    min={5}
                    defaultValue={p.cooldown_seconds}
                    onBlur={(e) => updateParty(p.id, { cooldown_seconds: Number(e.target.value) })}
                    style={{ width: 80 }}
                  />
                </label>
                <button onClick={() => updateParty(p.id, { detection_active: !p.detection_active })}>
                  {p.detection_active ? "Stop detection" : "Start detection"}
                </button>
                <button onClick={() => showOverlay(p)}>Show overlay</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section style={{ marginTop: 24 }}>
        <h3>Users</h3>
        <form onSubmit={createUser} className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            placeholder="username"
            value={newUser.username}
            onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
            autoCapitalize="none"
            required
          />
          <input
            type="password"
            placeholder="password (min 6)"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            required
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value as "user" | "admin" })}
          >
            <option value="user">user</option>
            <option value="admin">admin</option>
          </select>
          <button type="submit" disabled={creatingUser}>
            {creatingUser ? "Creating…" : "Create user"}
          </button>
        </form>

        <ul style={{ listStyle: "none", padding: 0 }}>
          {users.map((u) => (
            <li key={u.id} style={{ borderTop: "1px solid #333", padding: "8px 0" }}>
              <strong>{u.username}</strong> — {u.role} {u.is_active ? "" : "(inactive)"}
              <div className="row" style={{ gap: 8, marginTop: 4 }}>
                <button onClick={() => updateUser(u.id, { is_active: !u.is_active })}>
                  {u.is_active ? "Deactivate" : "Activate"}
                </button>
                <button onClick={() => updateUser(u.id, { role: u.role === "admin" ? "user" : "admin" })}>
                  Make {u.role === "admin" ? "user" : "admin"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {error && <p style={{ color: "salmon" }}>{error}</p>}
    </main>
  );
}
