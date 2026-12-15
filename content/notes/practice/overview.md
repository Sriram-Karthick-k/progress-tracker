# 0. Practice: the rules for creating a session

This note is the rules and nothing else, and it is locked. A practice session is a note in this folder, `practice-<N>.md`, written by an LLM. There are two kinds, and they share one numbering: **DSA** (a blind set of LeetCode problems, solved on LeetCode) and **MySQL** (query tasks with their own tables, run in the app against a real MySQL). The app turns the note into a Practice page. A DSA session also adds its problems to the Problems list. No code change and no rebuild.

## 1. When the user asks

"Create practice 5: DSA, a blind set of 5 problems", "MySQL, 4 tasks", "a blind 25", "10 graph problems", "5 SQL tasks", "25 problems with a time box of 1 week" (section 8), "5 problems, easy only", "up to Medium" (section 9). The number is how many problems or tasks. A request that names no kind is DSA. If they name a category, follow it; otherwise mix categories.

## 2. Steps

1. Get the facts. In the project: `node scripts/practice-tools.mjs pool`. In any other chat: ask the user to paste the output of `node scripts/practice-tools.mjs export`. It gives the next practice number, what they have solved, and what past sessions used.
2. DSA: pick the problems with section 3, and confirm each one: `node scripts/practice-tools.mjs show <number>` (real, free, the level) and `node scripts/practice-tools.mjs solved <numbers>` (not solved yet). MySQL: design the tasks with section 5.
3. Write `content/notes/practice/practice-<N>.md` in the format of section 4 (DSA) or section 6 (MySQL). Write the file on disk; do not use the Notebook editor, this folder is locked.
4. Run `node scripts/practice-tools.mjs check <N>` and fix everything until it prints READY. For MySQL this runs every task on the MySQL container (it is started if needed).
5. Reply as in section 7.

## 3. DSA: picking rules

- Size: 1 to 10 problems is a timed session, 30 minutes per problem. 11 to 25 is untimed (`Time box: none`). More than 25: split into several sessions, one note each, consecutive numbers. Both are the default; when the user gives a time box (section 8), that one is used instead.
- Blind: only problems the user has not solved (not Done in the tracker, not accepted on LeetCode), not used in any past session, and not premium. A revisit (solved before, but flagged or low confidence) is allowed only when the user asks, and at most 1 in 5.
- Easy to hard: the level never goes down from Q1 to the last problem. (Unless the user chose a difficulty, section 9.)
- Points: Easy 3, Medium 4 to 6 rising, Hard 8. Five problems are the classic 3, 4, 5, 6, 8 = 26.
- Variety: up to 8 problems all with different patterns; more than 8, at most 2 of one pattern. A set that is all the same type is the thing to avoid.
- Real problems only: every number, title, slug and level must be real LeetCode data, checked with `show`. Never invent one.

## 4. DSA: the note

````markdown
# 4. Practice 4: DSA, five problems, easy to hard

| # | Problem | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | [860 Lemonade Change](https://leetcode.com/problems/lemonade-change/) | Easy | 3 | | | Not started |
| Q2 | [1094 Car Pooling](https://leetcode.com/problems/car-pooling/) | Medium | 4 | | | Not started |

**Practice day: 2026-12-02.** Time box: 2 hours 30 minutes in total, 26 points. Java, submitted on LeetCode.
````

- Title: `# <N>. Practice <N>: DSA, <short description>`, the same N as the file name.
- Problem cell: `[<number> <Title>](https://leetcode.com/problems/<slug>/)`. Rows are Q1, Q2, ... in order. Every Status starts as `Not started`; the app changes it later.
- Facts line: `Practice day:` is today. `Time box: <H hours M minutes> in total, <P> points.` (or `Time box: none, <P> points.`, or the user's own time box, section 8), where P is the sum of the Points column.
- A DSA session is blind, so the note says nothing about what kind of problem anything is: no pattern, no key idea, no hint, no answer key, no statement, no extra sections. Only the title, the table and the facts line. The app hides the type of a problem everywhere until it is solved.

## 5. MySQL: designing the tasks

- Size: 1 to 12 tasks, 15 minutes per task. Four to six is a good session.
- Easy to hard, with the same points as DSA: Easy 3, Medium 4 to 6 rising, Hard 8 (or the difficulty the user chose, section 9).
- Interview style: the questions MySQL interviews really ask (anti-joins, top-N per group, running totals, gaps and islands, date arithmetic, self joins, conditional aggregation, deduplication). Different concepts in one session, and none repeated from a past MySQL session (the `pool` command lists them).
- Each task has its own tables (a `schema` block). Realistic names, 3 to 12 rows per table, enough rows that a wrong query gives a different answer than the right one, and the tricky cases present (ties, NULLs, a customer with no orders, a month with no sales).
- The expected output is whatever the reference query returns: 1 to 100 rows, never empty, the same on every run (no `RAND()`, `NOW()`, `UUID()`). MySQL 8.4 syntax.
- Say what to find, not how: the title and statement never name the technique (no "use a window function", "with a subquery", "group by", "join"). Name the output columns in backticks. When the rows must come back in an order, say so and write `Order: matters` (the reference query then needs an `ORDER BY` that gives one single order); otherwise the order of rows is ignored.
- The schema block holds only `CREATE TABLE` and `INSERT`. Nothing else is allowed.
- The reference query is one `SELECT` (or `WITH ... SELECT`) and goes inside an HTML comment, so the Notebook does not show it.

## 6. MySQL: the note

````markdown
# 5. Practice 5: MySQL, four tasks, easy to hard

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Customers with no orders | Easy | 3 | | | Not started |
| Q2 | Best paid in each department | Medium | 4 | | | Not started |

**Practice day: 2026-12-12.** Time box: 30 minutes in total, 7 points.

## Q1. Customers with no orders

Return the `name` of every customer who has never placed an order.

```sql schema
CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL);
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT NOT NULL, amount DECIMAL(8,2) NOT NULL);
INSERT INTO customers VALUES (1, 'Asha'), (2, 'Bilal');
INSERT INTO orders VALUES (1, 1, 250.00);
```

<!-- solution
SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;
-->

## Q2. Best paid in each department

...
````

- Title: `# <N>. Practice <N>: MySQL, <short description>`, the same N as the file name.
- The table has a `Task` column (the task title) instead of `Problem`. Rows are Q1, Q2, ... in order, and every Status starts as `Not started`.
- Facts line: `Practice day:` is today. `Time box: <time> in total, <P> points.` with 15 minutes per task (or the user's own time box, section 8), and P the sum of the Points column.
- One `## Q<k>. <title>` section per row, in order. Each holds: the statement in markdown (what to return, the output columns, and `Order: matters` when it applies), the `sql schema` fence, and the `<!-- solution ... -->` comment with the reference query.

## 7. The reply

Short: the practice number, the kind, the number of problems or tasks and the time box, then one line per item with its number or title and its level. Nothing else about them: no pattern, no hint, no "this is a classic". Tell the user to open the Practice page.

## 8. A time box the user chose

"Create practice 6: DSA, 25 problems, time box 1 week", or a prompt that says `With a time box of 1 week.`: the user's time box replaces the default and is used exactly, however many problems or tasks there are. Write it on the facts line as `Time box: <duration> in total, <P> points.`, in plain words: `1 week`, `3 days`, `2 hours 30 minutes`, `45 minutes`. Never `none`, never a recalculated default, never "168 hours". Run the check as `node scripts/practice-tools.mjs check <N> --time-box <minutes>` (1 day = 1440, 1 week = 10080), which fails until the line says exactly that.

A time box of a day or more is a deadline counted from the practice day, not a stopwatch (a weekly challenge: "25 problems in 1 week"). The page then shows the days left and the pace needed instead of the timer. It changes nothing about the problems or tasks: the picking rules, order and points are the same, and a set of 20 or 25 is fine. Without a chosen time box, use the default of the kind.

## 9. A difficulty the user chose

"Create practice 7: DSA, 5 problems, easy only", or a prompt that says `Difficulty: Easy only.` or `Difficulty: up to Medium.`: the user is not in the mood for the hard ones. The difficulty is a ceiling: no problem or task may be harder than it, for both kinds. Without a chosen difficulty it is "Up to Hard", which is every rule above.

- **Easy only**: every row is Easy, 3 points each. A MySQL task is Easy when it is one concept on one or two tables.
- **Up to Medium**: no Hard at all. The level still never goes down: about the first third Easy (3 points), the rest Medium (4 to 6 rising). A set of one or two may be all Medium.
- **Up to Hard** (the default): the easy-to-hard ramp of sections 3 and 5, ending on a Hard (8 points) when the set has five or more.

Everything else stays: the blind rule, the variety rule, real problems only, the points adding up on the facts line. Run the check as `node scripts/practice-tools.mjs check <N> --difficulty easy` (or `medium`), which fails while any row is harder than that, next to `--time-box` when the user chose one too.

## 10. Never

- Edit `lib/problems.ts`, `content/progress.json`, another practice note, or any code.
- Change a Status, a Start date or a Start time in a practice note: the Practice page and the LeetCode sync do that.
- Reuse a problem or a task from a past session, or a DSA problem the user has solved.
- Put solutions, code or the type of a problem in a DSA note or in the reply. (A MySQL note holds its reference query, hidden in the comment, and nothing else about technique.)
