---
name: practice
description: Create a practice session in this app, DSA ("create a blind 25", "practice of 5", "10 graph problems"), MySQL ("MySQL, 4 tasks", "5 SQL tasks"), LLD ("LLD, 3 design problems") or HLD ("HLD, 2 design problems"). DSA picks balanced, unsolved, real LeetCode problems; MySQL designs interview-style query tasks with their own tables and a reference query; LLD and HLD write fresh, varied design problems with a hidden rubric that Claude uses to review the user's approach. Writes content/notes/practice/practice-N.md and verifies it with the practice tools. Use whenever the user asks to create, generate or make a practice session, a contest, a blind set of problems, SQL practice tasks, or LLD / HLD practice.
---

# Creating a practice session

The full rules are in one locked note: [`content/notes/practice/overview.md`](../../../practice/overview.md). Read it completely and follow it. The summary below only says where to start.

1. Facts and the draw, once: `node scripts/practice-tools.mjs pool --kind <dsa|mysql|lld|hld> --count <N>` (add `--difficulty easy|medium` or `--patterns graph` when the user chose one; in another chat, ask for its output). It gives the next practice number and a random draw: what every row is about. The draw, not you, picks the patterns, problems, kinds of query and settings, so sessions do not keep repeating.
2. DSA: use the draw's pick for each row (an alternate only if the pick is premium or solved); confirm each with `show <number>` and `solved <numbers>`. MySQL: design each task around its drawn kind of query and setting (own tables, a reference query, no hint about the technique). LLD / HLD: write each problem in its drawn setting as overview section 10 says (a statement that names no pattern or technology, and a hidden rubric).
3. Write `content/notes/practice/practice-<N>.md` on disk, then `node scripts/practice-tools.mjs check <N> --require-draw` until it prints READY (add `--time-box <minutes>` or `--difficulty easy|medium` when the user chose one: overview sections 8 and 9). For MySQL the check runs every task on the MySQL container; LLD and HLD need no MySQL.
4. Reply with numbers or titles and levels only.

A DSA session is blind: the note and the reply never say what kind of problem anything is (no pattern, hint, key idea, answer key or statement). A session is only a note: no code changes, no edits to `lib/problems.ts` or `progress.json`.
