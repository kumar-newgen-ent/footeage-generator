# Footage Generator

A web tool for generating consistent AI-powered video clips for corporate
training modules. Build a cast, write scenarios, generate an opening frame with
Fal.ai, animate it with Runway ML, and export the sequence — no login required.

## Tech stack

| Concern | Tech |
| --- | --- |
| Frontend | Next.js 14 (App Router) + Tailwind CSS |
| Backend | Next.js API routes |
| Image generation | Fal.ai (`flux/dev`) |
| Video generation | Runway ML (`gen4_turbo`, image-to-video) |
| Prompt construction | Gemini 1.5 Flash |
| Database | Local JSON files (`/data`) |
| File storage | Local filesystem (`/public/generated`) |

No external database or cloud storage is required — everything persists on the
local machine.

## Prerequisites

- Node.js 18.18+ (tested on 22)
- A Fal.ai API key, a Gemini API key, and a Runway ML API key.

## Environment

All secrets live in `.env` (never hardcoded, never committed):

```
FAL_API_KEY=...
GEMINI_API_KEY=...
RUNWAY_API_KEY=...
```

## Setup

```bash
npm install
npm run dev          # http://localhost:3000
```

That's it. On first use the app creates `/data` (project JSON files) and writes
generated media under `/public/generated`.

## Where data lives

```
data/projects/{projectId}.json          # project + cast + clips (one file each)
public/generated/projects/{projectId}/characters/{characterId}/v{n}.png
public/generated/projects/{projectId}/clips/{clipId}/images/v{n}.png
public/generated/projects/{projectId}/clips/{clipId}/videos/v{n}.mp4
public/generated/pool/{presetId}.png     # cached preset headshots
```

Media is served by Next at `/generated/...`. Both `/data` and
`/public/generated` are git-ignored.

## The six screens

1. **Home** — create/open projects; recent projects as cards.
2. **Project Dashboard** — three panels: Cast (left), Clip Editor (center),
   Storyboard (right); top bar with Undo/Redo, Batch Edit, Export.
3. **Add Character** — pick from the preset pool or generate a new character
   (with version history and appearance lock).
4. **Clip Editor** — choose size (first clip), pick cast, describe the
   scenario/location/length, see a live Gemini prompt, generate the image.
5. **Image Review** — approve / regenerate / regenerate-with-feedback +
   version history.
6. **Video Generation** — Runway auto or specific motion, approve / regenerate +
   version history. Approval locks the clip to the storyboard.

### Other features

- **Style auto-lock** — after the first clip is approved, the style is
  extracted and locked so later clips match. Toggle in the Cast panel.
- **Batch Edit** — change location / style / character appearance across all or
  selected clips; affected clips reset for regeneration.
- **Undo / Redo** — `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`.
- **Export** — download approved clips as a `.zip` named by scene label.
- **Preview All** — play the full sequence in order.

### Generation states

Every generation action handles three states: **loading** (spinner + disabled
button), **failed** (error + retry), and **timeout** (after 30s: "taking longer
than expected" + cancel/retry — the request keeps running).

## Notes & limitations

- Runway `gen4_turbo` supports 5s and 10s durations and ratios 16:9 / 9:16 /
  1:1 (15s clamps to 10s). The approved still image is sent to Runway as a
  base64 data URI (because media is stored locally and not publicly reachable),
  so very large source images may exceed Runway's data-URI size limit.
- Export ships source-quality files; resolution transcoding would require
  bundling ffmpeg.
- This is a single-machine tool: the JSON store uses a per-project in-process
  lock, which is fine for local use but not for multi-instance deployments.
