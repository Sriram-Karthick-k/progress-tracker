# Search and sync

## Search (Ctrl+K)

One box for pages, problems, patterns, notes (title and text), resources, roadmaps, videos, interviews, practice sessions,
English talks and weekly plans.

## Sync

The Sync button runs `git add -A`, commits as `notes sync: <date>` and pushes.

- It takes **everything** that has changed in the folder, including code.
- The app also syncs by itself when the last commit is more than a day old and there are changes.
- Both are off on a read-only build.
- `data/` is not in git, so it is never synced.

**Code:** `components/layout/CommandPalette.tsx`, `lib/server/searchIndex.ts`, `app/api/sync/`
