// Supabase Edge Function: admin-create-user
// Creates an auth user + profile row. Caller must be an authenticated admin.
//
// Deploy: supabase functions deploy admin-create-user --no-verify-jwt=false
// (The CLI will use SUPABASE_SERVICE_ROLE_KEY from your project automatically.)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json(401, { error: "Missing Authorization header" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // 1. Identify the caller via their JWT
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: caller, error: callerErr } = await userClient.auth.getUser();
  if (callerErr || !caller.user) return json(401, { error: "Unauthorized" });

  // 2. Verify caller is an active admin
  const admin = createClient(url, serviceKey);
  const { data: profile } = await admin
    .from("profiles")
    .select("role, is_active")
    .eq("id", caller.user.id)
    .single();
  if (!profile || profile.role !== "admin" || !profile.is_active) {
    return json(403, { error: "Forbidden — admins only" });
  }

  // 3. Validate body
  let body: { username?: string; password?: string; role?: "user" | "admin" };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }
  const username = body.username?.trim().toLowerCase();
  const password = body.password;
  const role = body.role ?? "user";
  if (!username || !password) return json(400, { error: "username and password are required" });
  if (!/^[a-z0-9_]{2,32}$/.test(username)) return json(400, { error: "username must be 2-32 chars, [a-z0-9_]" });
  if (password.length < 6) return json(400, { error: "password must be at least 6 chars" });
  if (role !== "user" && role !== "admin") return json(400, { error: "role must be 'user' or 'admin'" });

  const email = `${username}@vcross.local`;

  // 4. Create the auth user (auto-confirmed so login works immediately)
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createErr || !created.user) {
    return json(400, { error: createErr?.message ?? "Failed to create auth user" });
  }

  // 5. Create the profile row; rollback the auth user on failure
  const { error: profileErr } = await admin.from("profiles").insert({
    id: created.user.id,
    username,
    role,
    is_active: true,
    must_change_password: true,
  });
  if (profileErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return json(400, { error: profileErr.message });
  }

  return json(200, { id: created.user.id, username, role });
});
