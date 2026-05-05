import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { startKeyListener, stopKeyListener } from "../lib/hotkey";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { Party, PartyMember } from "../lib/database.types";

const POSITIONS = [1, 2, 3, 4, 5];

export default function PartyRoom() {
  const { partyId } = useParams();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [party, setParty] = useState<Party | null>(null);
  const [member, setMember] = useState<PartyMember | null>(null);
  const [members, setMembers] = useState<PartyMember[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [zCount, setZCount] = useState(0);
  const [editingKey, setEditingKey] = useState(false);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const memberRef = useRef<PartyMember | null>(null);
  const partyRef = useRef<Party | null>(null);
  const readyAtRef = useRef<number>(0); // ms timestamp when cooldown expires

  // Keep refs in sync so the hotkey callback always has fresh state
  useEffect(() => { memberRef.current = member; }, [member]);
  useEffect(() => { partyRef.current = party; }, [party]);

  useEffect(() => {
    if (!partyId || !profile) return;
    const load = async () => {
      const { data: p } = await supabase.from("parties").select("*").eq("id", partyId).single();
      const { data: ms } = await supabase.from("party_members").select("*").eq("party_id", partyId);
      setParty(p);
      setMembers(ms ?? []);
      setMember(ms?.find((m) => m.user_id === profile.id) ?? null);

      // Seed cooldown state from last event
      const { data: lastEvent } = await supabase
        .from("ultimate_events")
        .select("ready_at")
        .eq("party_id", partyId)
        .eq("user_id", profile.id)
        .order("pressed_at", { ascending: false })
        .limit(1)
        .single();
      if (lastEvent?.ready_at) {
        readyAtRef.current = new Date(lastEvent.ready_at).getTime();
      }
    };
    load();

    const channel = supabase
      .channel(`party-${partyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "party_members", filter: `party_id=eq.${partyId}` },
        () => load())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "parties", filter: `id=eq.${partyId}` },
        (payload) => setParty(payload.new as Party))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [partyId, profile]);

  const setPosition = async (pos: number) => {
    if (!member) return;
    const { error } = await supabase
      .from("party_members")
      .update({ position: pos })
      .eq("id", member.id);
    if (error) setError(error.message);
  };

  const handleKeyCapture = async (e: React.KeyboardEvent) => {
    e.preventDefault();
    if (!member) return;
    // Ignore standalone modifier key presses — wait for the main key
    if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;

    const parts: string[] = [];
    if (e.ctrlKey) parts.push("CTRL");
    if (e.altKey) parts.push("ALT");
    if (e.shiftKey) parts.push("SHIFT");
    const mainKey = e.key === " " ? "SPACE" : e.key.length === 1 ? e.key.toUpperCase() : e.key.toUpperCase();
    parts.push(mainKey);
    const hotkey = parts.join("+");

    const { error } = await supabase
      .from("party_members")
      .update({ hotkey })
      .eq("id", member.id);
    if (error) setError(error.message);
    setEditingKey(false);
  };

  const toggleDetection = async () => {
    if (!member || !partyId || !profile) return;
    const next = !member.detection_enabled;
    const { error } = await supabase
      .from("party_members")
      .update({ detection_enabled: next })
      .eq("id", member.id);
    if (error) { setError(error.message); return; }

    if (next) {
      await startKeyListener(member.hotkey, async () => {
        const currentMember = memberRef.current;
        const currentParty = partyRef.current;
        if (!currentMember?.position) return;

        // Ignore if still on cooldown
        if (Date.now() < readyAtRef.current) return;

        const { error: insertErr } = await supabase.from("ultimate_events").insert({
          party_id: partyId,
          user_id: profile.id,
          position: currentMember.position,
        });
        if (insertErr) {
          console.error("[VCross] Key insert failed:", insertErr.message);
          setError(`Insert failed: ${insertErr.message}`);
        } else {
          // Mark cooldown locally so rapid presses are ignored
          readyAtRef.current = Date.now() + (currentParty?.cooldown_seconds ?? 30) * 1000;
          setZCount((c) => c + 1);
        }
      });
    } else {
      await stopKeyListener();
    }
  };

  const [overlayPos, setOverlayPos] = useState(() => {
    const saved = localStorage.getItem("overlayPos");
    return saved ? JSON.parse(saved) : { x: 40, y: 40 };
  });

  const saveOverlayPos = (x: number, y: number) => {
    const pos = { x, y };
    setOverlayPos(pos);
    localStorage.setItem("overlayPos", JSON.stringify(pos));
  };

  const toggleOverlay = async () => {
    try {
      const existing = await WebviewWindow.getByLabel("overlay");
      if (existing) {
        await existing.close();
        setOverlayVisible(false);
        return;
      }
    } catch {}

    if (!party) return;
    try {
      const overlay = new WebviewWindow("overlay", {
        url: `index.html#/overlay?party=${party.id}&cd=${party.cooldown_seconds}`,
        title: `VCross Overlay`,
        width: 600,
        height: 100,
        x: overlayPos.x,
        y: overlayPos.y,
        transparent: true,
        decorations: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        focus: false,
        shadow: false,
      });
      // Save position whenever the overlay is moved
      overlay.listen("tauri://move", (e) => {
        const { x, y } = e.payload as { x: number; y: number };
        saveOverlayPos(x, y);
      });
      overlay.once("tauri://destroyed", () => setOverlayVisible(false));
      setOverlayVisible(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open overlay");
    }
  };

  if (!party || !member) {
    return (
      <div className="loading">
        <div className="loading-spinner" />
      </div>
    );
  }

  const takenPositions = new Set(members.filter((m) => m.id !== member.id).map((m) => m.position));

  return (
    <main className="container">
      <div className="topbar fade-in">
        <h2>Party <span style={{ color: "var(--accent-light)" }}>{party.code}</span></h2>
        <button
          className="btn-sm"
          onClick={async () => {
            await stopKeyListener();
            const existing = await WebviewWindow.getByLabel("overlay").catch(() => null);
            if (existing) await existing.close();
            // Remove from party
            if (member) {
              await supabase.from("party_members").delete().eq("id", member.id);
            }
            navigate("/");
          }}
        >
          ← Leave party
        </button>
      </div>
      <div className="card card--wide fade-in">
        <p className="muted" style={{ textAlign: "center", marginBottom: 8 }}>
          Cooldown: <strong>{party.cooldown_seconds}s</strong>
        </p>

        <div className="section">
          <h3>Your Position</h3>
          <div className="position-grid">
            {POSITIONS.map((p) => (
              <button
                key={p}
                className={`position-btn ${member.position === p ? "position-btn--active" : ""} ${takenPositions.has(p) ? "position-btn--taken" : ""}`}
                onClick={() => setPosition(p)}
                disabled={takenPositions.has(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="section">
          <h3>Hotkey</h3>
          <div className="row gap-sm">
            {editingKey ? (
              <input
                autoFocus
                readOnly
                placeholder="Press any key…"
                onKeyDown={handleKeyCapture}
                onBlur={() => setEditingKey(false)}
                style={{ maxWidth: 180, textAlign: "center" }}
              />
            ) : (
              <>
                <span style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--accent-light)" }}>
                  {member.hotkey}
                </span>
                <button className="btn-sm" onClick={() => setEditingKey(true)} disabled={member.detection_enabled}>
                  Change key
                </button>
              </>
            )}
          </div>
          {member.detection_enabled && <p className="muted mt-sm">Stop tracking to change key.</p>}
        </div>

        <div className="section">
          <h3>Tracking</h3>
          <button
            onClick={toggleDetection}
            disabled={!member.position}
            className={member.detection_enabled ? "btn-danger w-full" : "btn-success w-full"}
          >
            {member.detection_enabled ? `⏹ Stop tracking [${member.hotkey}]` : `▶ Start tracking [${member.hotkey}]`}
          </button>
          {member.detection_enabled && zCount > 0 && (
            <p className="success-text mt-sm">✓ Captured {zCount} time{zCount > 1 ? "s" : ""}</p>
          )}
          {!member.position && <p className="muted mt-sm">Pick a position first.</p>}
        </div>

        <div className="section">
          <h3>Overlay</h3>
          <button
            onClick={toggleOverlay}
            className={`w-full ${overlayVisible ? "btn-danger" : "btn-primary"}`}
          >
            {overlayVisible ? "⏹ Hide overlay" : "👁 Show overlay"}
          </button>
          <div className="row gap-sm" style={{ marginTop: 10, fontSize: "0.85rem" }}>
            <label className="row gap-sm">
              X:
              <input
                type="number"
                value={overlayPos.x}
                onChange={(e) => saveOverlayPos(Number(e.target.value), overlayPos.y)}
                style={{ width: 70 }}
              />
            </label>
            <label className="row gap-sm">
              Y:
              <input
                type="number"
                value={overlayPos.y}
                onChange={(e) => saveOverlayPos(overlayPos.x, Number(e.target.value))}
                style={{ width: 70 }}
              />
            </label>
            <span className="muted">px from top-left · drag overlay to update</span>
          </div>
        </div>

        {error && <p className="error-text">{error}</p>}
      </div>
    </main>
  );
}
