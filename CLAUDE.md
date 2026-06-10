# CLAUDE.md

Guidance for working in this repo.

## What this is

"Footage Generator" — a Next.js 14 (App Router, JavaScript) tool that generates
consistent AI training-video clips. No auth. See `README.md` for the full
feature/screen list and setup.

## Commands

- `npm run dev` — dev server on :3000
- `npm run build` — production build (use this to catch errors)

## Storage architecture (local — no cloud)

- **Database:** local JSON files via `src/lib/store.js`. One file per project at
  `data/projects/{projectId}.json` shaped `{ project, characters[], clips[] }`.
  Writes are serialized with a per-project in-process mutex. Timestamps are ISO
  strings.
- **Media:** local filesystem via `src/lib/storage.js`, written under
  `public/generated/<path>` and served at `/generated/<path>`. The persisted
  `*GcsPath` fields hold the relative storage path (name kept for continuity).
  `uploadBuffer` / `downloadBuffer` / `fetchToBuffer` / `exists` mirror the old
  cloud API so routes are unchanged in shape.
- **Video:** Runway ML via `src/lib/runway.js` (`startVideoGeneration` +
  `pollVideoOperation`, REST `image_to_video` + `/tasks/{id}`, `RUNWAY_API_KEY`).

## Other lib

- `fal.js` (image gen), `gemini.js` (prompt construction + style extraction,
  with a deterministic local fallback), `constants.js` (client+server safe).
- Server-only modules (`store`, `storage`, `fal`, `gemini`, `runway`) start with
  `import "server-only"` — never import them into a client component.

## Layout

- `src/app/api/` — route handlers wrapped in `handler()` (`lib/http.js`), which
  normalizes errors to `{ ok, error, code }` and maps `code === "TIMEOUT"` to
  504.
- `src/app/` — `page.js` (Home), `project/[projectId]/page.js` (dashboard shell
  in `ProjectProvider`).
- `src/components/ui/` — design-system primitives.
- `src/components/dashboard/` — screens 2–6 + modals.
- `src/lib/ProjectContext.js` — single source of truth for the open project
  (state, mutations via `apiClient`, undo/redo command stack).

## Conventions

- Secrets only via env vars (`.env`: `FAL_API_KEY`, `GEMINI_API_KEY`,
  `RUNWAY_API_KEY`). Never hardcode keys. `.env`, `/data`, `/public/generated`
  are git-ignored.
- Client calls go through `src/lib/apiClient.js` — don't `fetch` API routes
  directly from components.
- Generation UI uses `useGeneration()` + `<GenerationOverlay>` for
  loading/failed/timeout. Reuse for any new generation action.
- Undoable mutations go through `ProjectContext.pushCommand`.
- Dark theme: navy + teal (`tailwind.config.js`); use `panel`, `input-base`,
  `label-base` classes from `globals.css`.

## Generation flow (per clip)

`build` → `image` (review) → `video` → `done`, derived from clip data in
`ClipEditor.js`. Video = start (`/api/generate/video`) + client-side polling
(`/api/generate/video/poll`) so the client owns the 30s timeout.

## Gotchas

- Runway gen4_turbo: 5s/10s only, ratios 16:9/9:16/1:1; the source image is sent
  as a base64 data URI (local files aren't publicly reachable).
- Style auto-lock fires once, on the first clip's video approval, then locks
  `project.styleData`.
- Preset pool headshots generate lazily and cache at
  `public/generated/pool/{id}.png` (stable via per-preset seed).
- Gemini falls back to a deterministic local prompt builder on failure, so the
  live preview is never empty.
