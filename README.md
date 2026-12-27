# Tideline

## Architecture
Static frontend (index.html, styles.css, app.js) calls Supabase: Auth (passwords and sessions),
the auto-generated REST API over PostgreSQL, and Realtime. Row-level security in schema.sql
limits each user to their own rows.

## Setup
1. Create a project at supabase.com.
2. Run schema.sql in the SQL Editor.
3. Copy config.example.js to config.js and add your project URL and anon key.
4. Run `npx serve .` (or `python3 -m http.server 3000`).
5. In Authentication > URL Configuration, set the Site URL to the address you serve from.

## Test checklist
- Register, confirm email, sign in, sign out.
- Create, edit, complete and delete a task; check dashboard numbers.
- Search, filter, sort; drag on the board (desktop); check the calendar.
- Open two windows: changes should appear in both.
- Sign in as a second user: none of the first user's tasks should show.
