import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import type { PartyMember, UltimateEvent } from "../lib/database.types";

interface OverlayState {
  partyId: string | null;
  cooldown: number;
}

const POLL_MS = 250;

export default function Overlay() {
  const params = useMemo(() => new URLSearchParams(window.location.hash.split("?")[1] ?? ""), []);
  const [state] = useState<OverlayState>({
    partyId: params.get("party"),
    cooldown: Number(params.get("cd") ?? 120),
  });

  const [members, setMembers] = useState<PartyMember[]>([]);
  const [latestByUser, setLatestByUser] = useState<Record<string, UltimateEvent>>({});
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!state.partyId) return;
    const id = setInterval(() => setNow(Date.now()), POLL_MS);
    return () => clearInterval(id);
  }, [state.partyId]);

  useEffect(() => {
    const partyId = state.partyId;
    if (!partyId) return;
    const load = async () => {
      const [{ data: ms }, { data: events }] = await Promise.all([
        supabase.from("party_members").select("*").eq("party_id", partyId),
        supabase.from("ultimate_events").select("*").eq("party_id", partyId).order("pressed_at", { ascending: false }),
      ]);
      setMembers(ms ?? []);
      const latest: Record<string, UltimateEvent> = {};
      for (const e of events ?? []) if (!latest[e.user_id]) latest[e.user_id] = e;
      setLatestByUser(latest);
    };
    load();

    const channel = supabase
      .channel(`overlay-${partyId}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "ultimate_events", filter: `party_id=eq.${partyId}` },
        (payload) => {
          const e = payload.new as UltimateEvent;
          setLatestByUser((prev) => ({ ...prev, [e.user_id]: e }));
        })
      .on("postgres_changes",
        { event: "*", schema: "public", table: "party_members", filter: `party_id=eq.${partyId}` },
        () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [state.partyId]);

  const ready = members.filter((m) => m.position).map((m) => {
    const last = latestByUser[m.user_id];
    const remaining = last ? Math.max(0, Math.ceil((new Date(last.ready_at).getTime() - now) / 1000)) : 0;
    return { member: m, remaining };
  });
  const readyCount = ready.filter((r) => r.remaining === 0).length;

  if (!state.partyId) {
    return <div style={{ color: "white", padding: 12, fontFamily: "sans-serif" }}>No party.</div>;
  }

  return (
    <div style={{
      fontFamily: "sans-serif",
      color: "white",
      background: "rgba(0,0,0,0.55)",
      padding: 12,
      borderRadius: 12,
      display: "flex",
      gap: 12,
      alignItems: "center",
    }}>
      <div style={{ fontSize: 24, fontWeight: 800 }}>{readyCount}/{ready.length}</div>
      <div style={{ display: "flex", gap: 8 }}>
        {ready.sort((a, b) => (a.member.position ?? 0) - (b.member.position ?? 0)).map(({ member, remaining }) => (
          <div key={member.id}
            style={{
              width: 56, height: 56, borderRadius: "50%",
              background: remaining === 0 ? "rgba(80,200,120,0.9)" : "rgba(255,90,90,0.85)",
              display: "flex", alignItems: "center", justifyContent: "center",
              flexDirection: "column", fontWeight: 700,
              boxShadow: remaining === 0 ? "0 0 12px rgba(80,200,120,0.8)" : "none",
            }}>
            <div style={{ fontSize: 18 }}>{member.position}</div>
            <div style={{ fontSize: 11 }}>{remaining === 0 ? "READY" : `${remaining}s`}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
