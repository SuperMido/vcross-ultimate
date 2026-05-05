export type Role = "user" | "admin";

export type Profile = {
  id: string;
  username: string;
  role: Role;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
};

export type Party = {
  id: string;
  code: string;
  name: string | null;
  created_by: string;
  cooldown_seconds: number;
  default_hotkey: string;
  detection_active: boolean;
  created_at: string;
};

export type PartyMember = {
  id: string;
  party_id: string;
  user_id: string;
  position: number | null;
  hotkey: string;
  detection_enabled: boolean;
  joined_at: string;
};

export type UltimateEvent = {
  id: string;
  party_id: string;
  user_id: string;
  position: number | null;
  pressed_at: string;
  ready_at: string;
};

type ProfileInsert = { id: string; username: string } & Partial<Omit<Profile, "id" | "username">>;
type PartyInsert = { code: string; created_by: string } & Partial<Omit<Party, "code" | "created_by">>;
type PartyMemberInsert = { party_id: string; user_id: string } & Partial<Omit<PartyMember, "party_id" | "user_id" | "id">>;
type UltimateEventInsert = { party_id: string; user_id: string; ready_at?: string } & Partial<UltimateEvent>;

export type Database = {
  public: {
    Tables: {
      profiles:        { Row: Profile;        Insert: ProfileInsert;        Update: Partial<Profile>;        Relationships: [] };
      parties:         { Row: Party;          Insert: PartyInsert;          Update: Partial<Party>;          Relationships: [] };
      party_members:   { Row: PartyMember;    Insert: PartyMemberInsert;    Update: Partial<PartyMember>;    Relationships: [] };
      ultimate_events: { Row: UltimateEvent;  Insert: UltimateEventInsert;  Update: Partial<UltimateEvent>;  Relationships: [] };
    };
    Views: {};
    Functions: {
      login: {
        Args: { p_username: string; p_password: string };
        Returns: Profile[];
      };
      create_user: {
        Args: { p_username: string; p_password: string; p_role?: Role };
        Returns: string;
      };
      change_password: {
        Args: { p_user_id: string; p_new_password: string };
        Returns: void;
      };
    };
    Enums: {};
    CompositeTypes: {};
  };
};
