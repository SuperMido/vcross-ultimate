# VCross Ultimate

Team ultimate-tracker overlay for Windows. Built with Tauri 2 + React + Supabase Postgres.

## Stack

- **Desktop**: Tauri 2 (Rust shell) + React 19 + TypeScript + Vite
- **Backend**: Supabase Postgres + Realtime (free tier). **No Supabase Auth** — usernames + bcrypt passwords live in `public.profiles`. RLS is off; trusted-client model.
- **Global hotkey**: `tauri-plugin-global-shortcut` listens for `Z` system-wide
- **Overlay**: transparent always-on-top Tauri window (borderless games only)

> Security note: anyone with the anon key (i.e. anyone with the `.exe`) has full Postgres access. Passwords are bcrypt-hashed so a leak isn't catastrophic, but treat this app as internal-only.

## First-time setup

### 1. Install Rust (one-time, dev machine)

```sh
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source $HOME/.cargo/env
```

### 2. Create a Supabase project

1. https://supabase.com → new project (free tier).
2. SQL Editor → paste `supabase/schema.sql` → run. (The script is idempotent — you can re-run it any time to wipe + recreate.)
3. Project Settings → API → copy `Project URL` and `anon` public key.

The schema seeds a default admin: **username `admin`, password `changeme`**. Log in once and change it from the admin dashboard.

### 3. Local env

Create `.env` in project root:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=ey...
```

### 4. Install + run

```sh
npm install
npm run tauri dev
```

## Creating users

In the running app: log in as admin → bottom of dashboard → "Create user" form. The form calls `public.create_user(username, password, role)` directly — bcrypt-hashes the password and inserts the row. Done.

To create a user manually in SQL Editor:
```sql
select public.create_user('alice', 'secret123', 'user');
```

To reset a password:
```sql
select public.change_password('<user-uuid>', 'newpass');
```

## How it works

- **Login**: username + password → `supabase.rpc("login", {...})` returns the profile if bcrypt verifies. The profile is cached in `localStorage`.
- **User flow**: log in → enter party code → pick position → toggle "track my Z". Z keypresses insert `ultimate_events` rows.
- **Admin flow**: create party (auto code), set cooldown, toggle detection, manage users, show overlay.
- **Overlay window**: separate Tauri window subscribed to `ultimate_events` realtime. Icons turn green when cooldown expires.

Open the overlay pointed at a party with:
```
index.html#/overlay?party=<partyId>&cd=<cooldownSeconds>
```

## Project layout

```
src/
  lib/
    supabase.ts        Supabase client
    database.types.ts  Row types + RPC signatures
    auth.tsx           localStorage session + login RPC
    hotkey.ts          Z-key global shortcut wrapper
  routes/
    Login.tsx
    JoinParty.tsx
    PartyRoom.tsx      User: position + toggle
    AdminDashboard.tsx Admin: parties, users, cooldown, detection
    Overlay.tsx        Transparent overlay window
src-tauri/             Tauri shell (Rust)
supabase/schema.sql    Tables, RPC functions, realtime, triggers
```

## Building for Windows

On the Windows machine: clone, install Rust + Node, then `npm install && npm run tauri build`. Installer lands in `src-tauri/target/release/bundle/`.
