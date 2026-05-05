import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import type { PartyMember, UltimateEvent } from "../lib/database.types";

interface OverlayState {
  partyId: string | null;
  cooldown: number;
}

type MemberWithName = PartyMember & { username: string };

const POLL_MS = 250;

export default function Overlay() {
  const params = useMemo(() => new URLSearchParams(window.location.hash.split("?")[1] ?? ""), []);
  const [state] = useState<OverlayState>({
    partyId: params.get("party"),
    cooldown: Number(params.get("cd") ?? 120),
  });

  const [members, setMembers] = useState<MemberWithName[]>([]);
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
      const [{ data: ms }, { data: events }, { data: profiles }] = await Promise.all([
        supabase.from("party_members").select("*").eq("party_id", partyId),
        supabase.from("ultimate_events").select("*").eq("party_id", partyId).order("pressed_at", { ascending: false }),
        supabase.from("profiles").select("id, username"),
      ]);

      const nameMap: Record<string, string> = {};
      for (const p of profiles ?? []) nameMap[p.id] = p.username;

      const membersWithNames: MemberWithName[] = (ms ?? []).map((m) => ({
        ...m,
        username: nameMap[m.user_id] ?? "???",
      }));
      setMembers(membersWithNames);

      const latest: Record<string, UltimateEvent> = {};
      for (const e of events ?? []) if (!latest[e.user_id]) latest[e.user_id] = e;
      setLatestByUser(latest);
    };
    load();

    const pollId = setInterval(load, 3000);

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
    return () => {
      clearInterval(pollId);
      supabase.removeChannel(channel);
    };
  }, [state.partyId]);

  // Show all party members
  const playerStates = members
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
    .map((m) => {
      const last = latestByUser[m.user_id];
      const remaining = last ? Math.max(0, Math.ceil((new Date(last.ready_at).getTime() - now) / 1000)) : 0;
      return { member: m, remaining };
    });

  const readyCount = playerStates.filter((r) => r.remaining === 0 && r.member.position).length;
  const totalWithPos = playerStates.filter((r) => r.member.position).length;

  if (!state.partyId) {
    return <div className="overlay-container"><span>No party connected.</span></div>;
  }

  if (playerStates.length === 0) {
    return (
      <div className="overlay-container">
        <span style={{ opacity: 0.7 }}>Waiting for players to pick positions…</span>
      </div>
    );
  }

  return (
    <div className="overlay-container" data-tauri-drag-region>
      <div className="overlay-summary">
        <div className="overlay-count">{readyCount}/{totalWithPos}</div>
        <div className="overlay-label">READY</div>
      </div>
      <div className="overlay-players">
        {playerStates.map(({ member, remaining }) => (
          <div
            key={member.id}
            className={`overlay-player ${
              !member.position ? "overlay-player--nopos" :
              remaining === 0 ? "overlay-player--ready" : "overlay-player--cooldown"
            }`}
          >
            <div className="overlay-player-pos">
              {member.position ?? "–"}
            </div>
            <div className="overlay-player-info">
              <div className="overlay-player-name">{member.username}</div>
              <div className="overlay-player-time">
                {!member.position ? "No pos" : remaining === 0 ? "READY" : `${remaining}s`}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
