import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { startZListener, stopZListener } from "../lib/hotkey";
import type { Party, PartyMember } from "../lib/database.types";

const POSITIONS = [1, 2, 3, 4, 5];

export default function PartyRoom() {
  const { partyId } = useParams();
  const { profile } = useAuth();
  const [party, setParty] = useState<Party | null>(null);
  const [member, setMember] = useState<PartyMember | null>(null);
  const [members, setMembers] = useState<PartyMember[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!partyId || !profile) return;
    const load = async () => {
      const { data: p } = await supabase.from("parties").select("*").eq("id", partyId).single();
      const { data: ms } = await supabase.from("party_members").select("*").eq("party_id", partyId);
      setParty(p);
      setMembers(ms ?? []);
      setMember(ms?.find((m) => m.user_id === profile.id) ?? null);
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

  const toggleDetection = async () => {
    if (!member || !party || !partyId || !profile) return;
    const next = !member.detection_enabled;
    const { error } = await supabase
      .from("party_members")
      .update({ detection_enabled: next })
      .eq("id", member.id);
    if (error) { setError(error.message); return; }

    if (next && party.detection_active) {
      await startZListener(async () => {
        await supabase.from("ultimate_events").insert({
          party_id: partyId,
          user_id: profile.id,
          position: member.position,
          ready_at: new Date().toISOString(),
        });
      });
    } else {
      await stopZListener();
    }
  };

  if (!party || !member) return <main className="container"><p>Loading party…</p></main>;

  const takenPositions = new Set(members.filter((m) => m.id !== member.id).map((m) => m.position));

  return (
    <main className="container">
      <h1>Party {party.code}</h1>
      <p>Cooldown: {party.cooldown_seconds}s · Detection: {party.detection_active ? "ON" : "OFF (admin not started)"}</p>

      <section>
        <h3>Position</h3>
        <div className="row" style={{ gap: 8 }}>
          {POSITIONS.map((p) => (
            <button
              key={p}
              onClick={() => setPosition(p)}
              disabled={takenPositions.has(p)}
              style={{ fontWeight: member.position === p ? 700 : 400 }}
            >
              {p}{takenPositions.has(p) ? " (taken)" : ""}
            </button>
          ))}
        </div>
      </section>

      <section style={{ marginTop: 24 }}>
        <button onClick={toggleDetection} disabled={!party.detection_active || !member.position}>
          {member.detection_enabled ? "Stop tracking my Z" : "Start tracking my Z"}
        </button>
        {!member.position && <p style={{ fontSize: 12, opacity: 0.7 }}>Pick a position first.</p>}
        {!party.detection_active && <p style={{ fontSize: 12, opacity: 0.7 }}>Wait for admin to start detection.</p>}
      </section>

      {error && <p style={{ color: "salmon" }}>{error}</p>}
    </main>
  );
}
