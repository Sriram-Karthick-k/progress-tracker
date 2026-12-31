# Interview Prep

A local app for preparing for backend interviews: problem tracking, a weekly study plan, a markdown notebook, video
lessons, timed practice sessions and spoken mock interviews. Your notes and progress are plain files in this folder, so
there is no database to set up.

## Start

```bash
npm install
npm run dev          # http://localhost:7373
```

On Windows you can double-click `InterviewPrep.exe` instead. It rebuilds the app when the code has changed, then serves it
at the same address. On macOS or Linux, run `tools/run.sh`.

## Documentation

| Page | What is in it |
| --- | --- |
| [Getting started](docs/getting-started.md) | What to install, what is optional, syncing and your data |
| [Commands](docs/commands.md) | Every command in one place |
| [Project structure](docs/project-structure.md) | Where code, content and data live |
| [Features](docs/README.md) | One page for each part of the app |

## One thing to know first

The **Sync** button stages **everything** in this folder (`git add -A`), commits it and pushes. The app also does this by
itself when the last commit is more than a day old and something has changed. Do not leave anything in the folder that you
would not want pushed.
