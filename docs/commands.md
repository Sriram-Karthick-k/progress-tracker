# Commands

Run these from the project folder.

## Run

| Command | What it does |
| --- | --- |
| `npm run dev` | development server with hot reload, port 7373 |
| `npm run build` | production build |
| `npm start` | serve the production build, port 7373 |

## Check your changes

| Command | What it does |
| --- | --- |
| `npm run check` | everything below: types, tests, data |
| `npm run typecheck` | TypeScript |
| `npm test` | all tests in `tests/` |
| `npm run data:check` | the problem and topic data is consistent |
| `npm run lessons:check` | every video lesson follows the format |
| `npm run voice:test` | the Python voice service (needs the voice setup) |

## Content

| Command | What it does |
| --- | --- |
| `npm run lessons:notes` | write notes for lessons that have none; add `-- <id>` to redo some |
| `npm run plan:check -- <monday>` | check a weekly plan, for example `2026-12-28` |
| `npm run practice -- show <number>` | one LeetCode problem |
| `npm run practice -- pool --kind dsa --count 5` | the random draw for a new session (**replaces** the current draw) |
| `npm run practice -- check <session number>` | check a practice session |

## Set up

| Command | What it does |
| --- | --- |
| `npm run voice:setup` | install the voice engine (safe to repeat; downloads about 1 GB) |
| `npm run launcher:build` | rebuild `InterviewPrep.exe`; only needed after editing `tools/launcher.cs` |

`launcher:build` also builds the app, so stop `npm run dev` first.

## Why some scripts are also run with `node`

When the app asks Claude to write a plan or a session, Claude is only allowed to run `node scripts/plan-tools.mjs` and
`node scripts/practice-tools.mjs`. Keep those two files where they are.
