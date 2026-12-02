---
name: contest
description: Create a contest in this app ("create a blind 25", "contest of 5", "10 graph problems"): pick balanced, unsolved, real LeetCode problems, write content/notes/contest/contest-N.md (a title, a table and a facts line, nothing that reveals the problem type), and verify it with the contest tools. Use whenever the user asks to create, generate or make a contest or a blind set of problems.
---

# Creating a contest

The full rules are in one locked note: [`content/notes/contest/overview.md`](../../../contest/overview.md). Read it completely and follow it. The summary below only says where to start.

1. Facts: `node scripts/contest-tools.mjs pool` (in another chat, ask for the output of `... export`).
2. Pick real, unsolved problems, easy to hard, with different patterns. Confirm each with `show <number>` and `solved <numbers>`.
3. Write `content/notes/contest/contest-<N>.md` on disk, then `node scripts/contest-tools.mjs check <N>` until it prints READY.
4. Reply with numbers, titles and levels only.

A contest is blind: the note and the reply never say what kind of problem anything is (no pattern, hint, key idea, answer key or statement). A contest is only a note: no code changes, no edits to `lib/problems.ts` or `progress.json`.
