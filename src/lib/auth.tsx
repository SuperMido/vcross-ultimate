import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import type { Profile } from "./database.types";

const STORAGE_KEY = "vcross_session";

interface AuthCtx {
  profile: Profile | null;
  loading: boolean;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try { setProfile(JSON.parse(stored)); } catch { /* ignore corrupt session */ }
    }
    setLoading(false);
  }, []);

  const signIn = async (username: string, password: string) => {
    const { data, error } = await supabase.rpc("login", {
      p_username: username,
      p_password: password,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : null;
    if (!row) throw new Error("Invalid username or password");
    setProfile(row as Profile);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(row));
  };

  const signOut = async () => {
    setProfile(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  const updateProfile = (patch: Partial<Profile>) => {
    setProfile((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  return <Ctx.Provider value={{ profile, loading, signIn, signOut, updateProfile }}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used within AuthProvider");
  return v;
};
