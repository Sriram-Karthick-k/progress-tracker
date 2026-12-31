# Project structure

```
app/            pages and API routes (the folder name is the URL)
components/     screens and controls, one folder per feature
lib/            logic, one folder per feature
content/        what you and Claude write: notes, lessons, plans, prompts, progress
data/           private runtime files, not in git
scripts/        command-line helpers
tests/          tests, one folder per feature
voice-service/  the Python speech engine
tools/          the desktop launcher and run scripts
specs/          design documents of the interview module
docs/           this documentation
```

## lib

| Folder | What |
| --- | --- |
| `interview/`, `english/`, `lesson/`, `practice/`, `plan/`, `notes/` | the logic of that feature |
| `problems/` | the problem list, LeetCode import and the solved ledger |
| `progress/` | statuses, revision, activity feed |
| `learn/` | resources and roadmaps |
| `claude/` | running the `claude` command and filling prompts |
| `voice/` | starting and talking to the speech engine |
| `appearance/` | themes, menu layouts, motion |
| `server/` | search index and the this-PC-only guard |

## components

One folder per screen (`dashboard/`, `problems/`, `notebook/`, ...). Shared pieces are in `ui/` (controls),
`layout/` (menu, command palette) and `progress/` (status, stars, flags, rings).

## Prompts

Every prompt sent to Claude is a markdown file in `content/prompts/<area>/`. Edit the file; it is read again on each use.

## Rules when changing things

- Anything sticky or full height must allow for the top bar: use the `--nav-top` CSS variable.
- A file that `scripts/practice-tools.mjs` or `scripts/plan-tools.mjs` loads cannot use `@/` imports.
- Run `npm run check` before syncing.
