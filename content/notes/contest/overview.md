# 0. Contests: the rules for creating one

This note is the rules and nothing else, and it is locked. A contest is a note in this folder, `contest-<N>.md`, written by an LLM and solved by the user on LeetCode. The app turns the note into a Contests page and adds its problems to the Problems list, with no code change and no rebuild.

## 1. When the user asks

"Create a blind 25", "contest of 5", "10 graph problems", or "Create contest 4: a blind set of 7 problems". The number is how many problems. If they name a category, follow it; otherwise mix categories.

## 2. Steps

1. Get the facts. In the project: `node scripts/contest-tools.mjs pool`. In any other chat: ask the user to paste the output of `node scripts/contest-tools.mjs export`. It gives the next contest number, what they have solved, and what past contests used.
2. Pick the problems with the rules in section 3.
3. Confirm each pick: `node scripts/contest-tools.mjs show <number>` (real, free, the level) and `node scripts/contest-tools.mjs solved <numbers>` (not solved yet).
4. Write `content/notes/contest/contest-<N>.md` in the format of section 4. Write the file on disk; do not use the Notebook editor, this folder is locked.
5. Run `node scripts/contest-tools.mjs check <N>` and fix everything until it prints READY.
6. Reply as in section 5.

## 3. Picking rules

- Size: 1 to 10 problems is a timed contest, 30 minutes per problem. 11 to 25 is untimed (`Time box: none`). More than 25: split into several contests, one note each, consecutive numbers.
- Blind: only problems the user has not solved (not Done in the tracker, not accepted on LeetCode), not used in any past contest, and not premium. A revisit (solved before, but flagged or low confidence) is allowed only when the user asks, and at most 1 in 5.
- Easy to hard: the level never goes down from Q1 to the last problem.
- Points: Easy 3, Medium 4 to 6 rising, Hard 8. Five problems are the classic 3, 4, 5, 6, 8 = 26.
- Variety: up to 8 problems all with different patterns; more than 8, at most 2 of one pattern. A set that is all the same type is the thing to avoid.
- Real problems only: every number, title, slug and level must be real LeetCode data, checked with `show`. Never invent one.

## 4. The note

```markdown
# 4. Contest 4: five problems, easy to hard

| # | Problem | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | [860 Lemonade Change](https://leetcode.com/problems/lemonade-change/) | Easy | 3 | | | Not started |
| Q2 | [1094 Car Pooling](https://leetcode.com/problems/car-pooling/) | Medium | 4 | | | Not started |

**Contest day: 2026-12-02.** Time box: 2 hours 30 minutes in total, 26 points. Java, submitted on LeetCode.
```

- Title: `# <N>. Contest <N>: <short description>`, the same N as the file name.
- Problem cell: `[<number> <Title>](https://leetcode.com/problems/<slug>/)`. Rows are Q1, Q2, ... in order. Every Status starts as `Not started`; the app changes it later.
- Facts line: `Contest day:` is today. `Time box: <H hours M minutes> in total, <P> points.` (or `Time box: none, <P> points.`), where P is the sum of the Points column.
- A contest is blind, so the note says nothing about what kind of problem anything is: no pattern, no key idea, no hint, no answer key, no statement, no extra sections. Only the title, the table and the facts line. The app hides the type of a contest problem everywhere until it is solved.

## 5. The reply

Short: the contest number, the number of problems and the time box, then one line per problem with its number, title and level. Nothing else about them: no pattern, no hint, no "this is a classic". Tell the user to open the Contests page.

## 6. Never

- Edit `lib/problems.ts`, `content/progress.json`, another contest note, or any code.
- Change a Status, a Start date or a Start time in a contest note: the Contests page and the LeetCode sync do that.
- Reuse a problem from a past contest, or one the user has solved.
- Put solutions, code or the type of a problem in the note or the reply.
