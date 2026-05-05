# Copilot Instructions — VCross Ultimate

## Build & Run

```sh
npm install              # install frontend deps
npm run tauri dev        # run dev (starts Vite + Tauri)
npm run build            # TS check + Vite production build (frontend only)
npm run tauri build      # full desktop build → src-tauri/target/release/bundle/
```

No test runner or linter is configured.

## Architecture

Tauri 2 desktop app (Rust shell + React 19 frontend) with Supabase Postgres as the backend. There is **no Supabase Auth** — authentication uses a custom `login` RPC that verifies bcrypt passwords against `public.profiles`. Sessions are stored in `localStorage` (no tokens/JWTs from Supabase).

### Data flow

1. User logs in → `supabase.rpc("login")` → profile cached in localStorage via `AuthProvider`.
2. User joins a party, picks a position, enables Z tracking.
3. Global hotkey (`Z`) is captured system-wide via `tauri-plugin-global-shortcut` → inserts `ultimate_events` row.
4. Overlay window subscribes to `ultimate_events` via Supabase Realtime and shows cooldown timers.

### Key layers

| Layer | Location | Notes |
|-------|----------|-------|
| Tauri shell (Rust) | `src-tauri/` | Minimal — registers plugins, no custom commands |
| React frontend | `src/` | Vite, React Router hash-mode |
| Auth context | `src/lib/auth.tsx` | `AuthProvider` + `useAuth()` hook |
| Supabase client | `src/lib/supabase.ts` | Typed with `Database` generic |
| DB types | `src/lib/database.types.ts` | Hand-written; keep in sync with schema |
| Schema | `supabase/schema.sql` | Idempotent DDL — tables, RPC functions, triggers |

### Windows (Tauri)

- **main**: standard app window (login, party, admin dashboard)
- **overlay**: transparent, always-on-top, borderless — opened at `#/overlay?party=<id>&cd=<seconds>`

## Conventions

- **No Supabase Auth**: all auth goes through custom RPCs (`login`, `create_user`, `change_password`). Never import or use `supabase.auth.*`.
- **RLS is off**: the app uses a trusted-client model. Security boundary is "whoever has the `.exe`".
- **Types are hand-maintained**: `src/lib/database.types.ts` mirrors Supabase tables/RPCs manually (no codegen). Update it when changing the schema.
- **Version must match in two places**: `package.json` version and `src-tauri/tauri.conf.json` version must stay in sync for auto-update to work.
- **Environment variables**: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (local) and GitHub Secrets (CI).
- **Releasing**: bump version in both files, push a `v*` tag. The GitHub Action builds Mac + Windows and publishes a signed release with `latest.json`.

## Supabase Schema

The schema lives in `supabase/schema.sql`. Core tables:

- `profiles` — users with bcrypt-hashed passwords, role (`user`|`admin`), `is_active`, `must_change_password`
- `parties` — game rooms with cooldown config and detection toggle
- `party_members` — join table (user ↔ party, position, detection flag)
- `ultimate_events` — Z-key press log with `pressed_at` and computed `ready_at`

RPC functions: `login`, `create_user`, `change_password` (all in schema.sql).
