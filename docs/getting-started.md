# Getting started

## Needed

- **Node.js 22.18 or newer.** The helper scripts read TypeScript files directly with Node.
- **git**, with a remote you can push to, if you want the Sync button.

```bash
npm install
npm run dev          # http://localhost:7373
```

## Optional, only for some features

| You want | You need |
| --- | --- |
| Claude to write plans, practice sessions, lessons and reviews, or to run an interview | the `claude` command, installed and signed in |
| MySQL practice sessions | Docker Desktop or Rancher Desktop (the app starts a `mysql:8.4` container) |
| Spoken interviews, English practice, lesson voice-overs | Windows and Python 3.13; press **Set up voice engine** on the Interview page, or run `npm run voice:setup` |

## Ways to run it

| How | When |
| --- | --- |
| `InterviewPrep.exe` (Windows) | everyday use; rebuilds by itself when the code changed |
| `tools/run.sh` (macOS, Linux) | everyday use; `tools/run.sh --dev` for hot reload |
| `npm run dev` | changing the code |

The server listens on your whole network, so a phone on the same Wi-Fi can open it. Actions that run a program on the PC
(Claude, MySQL, the voice engine) are accepted only from the PC itself.

## A read-only copy

Set `NEXT_PUBLIC_NOTES_READONLY=1` before building (see `.env.example`). Editing, saving progress and Sync are then turned
off, which is what you want for a copy that others can reach.

## Your data

| What | Where | In git |
| --- | --- | --- |
| Notes | `content/notes/` | yes |
| Progress, activity log, LeetCode username | `content/progress.json` | yes |
| Weekly plans | `content/plans/` | yes |
| Video lessons | `content/lessons/` | yes |
| Interviews, English talks, practice answers, voice-overs, solved LeetCode list | `data/` | **no** |
| Theme and layout | the browser | no |

`data/` is only on this PC. Back it up yourself if you want to keep it.
