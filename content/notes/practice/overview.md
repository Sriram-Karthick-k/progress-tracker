# 0. Practice: the rules for creating a session

This note is the rules and nothing else, and it is locked. A practice session is a note in this folder, `practice-<N>.md`, written by an LLM. There are four kinds, and they share one numbering: **DSA** (a blind set of LeetCode problems, solved on LeetCode), **MySQL** (query tasks with their own tables, run in the app against a real MySQL), **LLD** (class design problems, answered with a class sketch in the app) and **HLD** (system design problems, answered with a whiteboard and notes in the app). On the MySQL, LLD and HLD pages the user can ask Claude to check their approach; for that the note holds the reference query or the rubric, hidden. The app turns the note into a Practice page. A DSA session also adds its problems to the Problems list. No code change and no rebuild.

## 1. When the user asks

"Create practice 5: DSA, a blind set of 5 problems", "MySQL, 4 tasks", "a blind 25", "10 graph problems", "5 SQL tasks", "LLD, 3 design problems", "HLD, 2 design problems", "25 problems with a time box of 1 week" (section 8), "5 problems, easy only", "up to Medium" (section 9). The number is how many problems or tasks. A request that names no kind is DSA. If they name a category, pass it to `pool` as `--patterns`; otherwise the draw mixes the categories.

## 2. Steps

1. Get the facts and the draw. In the project: `node scripts/practice-tools.mjs pool --kind <dsa|mysql|lld|hld> --count <N>`, adding `--difficulty easy|medium` when the user chose one (section 9) and `--patterns "<words>"` when they named a category (`--patterns graph` for "10 graph problems"). Run it ONCE, a second run replaces the draw. It prints the next practice number, what past sessions used, and the draw (section 2a). In any other chat: ask the user to paste the output of that command, and of `node scripts/practice-tools.mjs export`.
2. Build the session from the draw. DSA: confirm each problem with `node scripts/practice-tools.mjs show <number>` (real, free, the level) and `node scripts/practice-tools.mjs solved <numbers>` (not solved yet), section 3. MySQL: design the tasks, section 5. LLD or HLD: design the problems, section 10.
3. Write `content/notes/practice/practice-<N>.md` in the format of section 4 (DSA), section 6 (MySQL) or section 11 (LLD, HLD). Write the file on disk; do not use the Notebook editor, this folder is locked.
4. Run `node scripts/practice-tools.mjs check <N> --require-draw` and fix everything until it prints READY. For MySQL this runs every task on the MySQL container (it is started if needed).
5. Reply as in section 7.

### 2a. The draw

Left to choose, an LLM keeps coming back to the same patterns, the same eight SQL ideas, the same customers-and-orders tables, so the choice is not yours. `pool` makes a random draw (seeded, leaning on whatever past sessions used least, so every pattern and every kind of query comes round again) and prints one block per row: its level and what it is about.

- DSA: a pattern, a PICK (a real LeetCode problem of that pattern, from the app's list or from LeetCode's whole list) and ALTERNATES. Use the pick. Only when it is premium, solved, or not what `show` says, take an alternate of the same row.
- MySQL: a kind of query and a setting. The task is built around that kind of query, in tables of that setting (names you invent), at that level.
- LLD and HLD: a setting. The system is a specific, realistic one in that setting.

Never swap a row of the draw for one you like better, never add or drop a row, never reorder levels. `check` holds the session to the draw: a DSA problem that is not its row's pick or alternate fails, and so does a MySQL reference query that shows nothing of its row's kind of query.

## 3. DSA: picking rules

- Size: 1 to 10 problems is a timed session, 30 minutes per problem. 11 to 25 is untimed (`Time box: none`). More than 25: split into several sessions, one note each, consecutive numbers. Both are the default; when the user gives a time box (section 8), that one is used instead.
- Blind: only problems the user has not solved (not Done in the tracker, not accepted on LeetCode, not in the solved ledger: the list the user imports on the Problems page plus every accepted submission the sync has seen, which `solved` reports), not used in any past session, and not premium. The draw already leaves those out; `show` and `solved` confirm it. The user can also swap a row they have already solved, so the app never hands it out again. A revisit (solved before, but flagged or low confidence) is allowed only when the user asks (`pool` then takes `--revisit`), and at most 1 in 5.
- Easy to hard: the level never goes down from Q1 to the last problem. The draw gives the levels. (Unless the user chose a difficulty, section 9.)
- Points: Easy 3, Medium 4 to 6 rising, Hard 8. Five problems are the classic 3, 4, 5, 6, 8 = 26.
- Variety: the draw gives up to 8 problems all different patterns; more than 8, at most 2 of one pattern, and over the sessions every pattern comes round. Do not pick patterns or problems yourself.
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
- Interview style: the questions MySQL interviews really ask, one per row, and the kind of query of each row is the draw's (section 2a), not your choice: a different kind in every row, and none that a past MySQL session already used most (the draw leans on the least used; `pool` lists them). The reference query must really use that kind of query.
- Setting: the tables come from the row's drawn setting (a hospital's wards, a ferry timetable, a tournament's matches), never the first customers, orders and employees that come to mind unless the setting is that. Never the same tables as another task of the session or of a past one.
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

Short: the practice number, the kind, the number of problems or tasks and the time box, then one line per item with its number or title and its level. Nothing else about them: no pattern, no hint, no "this is a classic", and for LLD and HLD no design, no pattern and no rubric. Tell the user to open the Practice page.

## 8. A time box the user chose

"Create practice 6: DSA, 25 problems, time box 1 week", or a prompt that says `With a time box of 1 week.`: the user's time box replaces the default and is used exactly, however many problems or tasks there are. Write it on the facts line as `Time box: <duration> in total, <P> points.`, in plain words: `1 week`, `3 days`, `2 hours 30 minutes`, `45 minutes`. Never `none`, never a recalculated default, never "168 hours". Run the check as `node scripts/practice-tools.mjs check <N> --time-box <minutes>` (1 day = 1440, 1 week = 10080), which fails until the line says exactly that.

A time box of a day or more is a deadline counted from the practice day, not a stopwatch (a weekly challenge: "25 problems in 1 week"). The page then shows the days left and the pace needed instead of the timer. It changes nothing about the problems or tasks: the picking rules, order and points are the same, and a set of 20 or 25 is fine. Without a chosen time box, use the default of the kind.

## 9. A difficulty the user chose

"Create practice 7: DSA, 5 problems, easy only", or a prompt that says `Difficulty: Easy only.` or `Difficulty: up to Medium.`: the user is not in the mood for the hard ones. The difficulty is a ceiling: no problem or task may be harder than it, for both kinds. Without a chosen difficulty it is "Up to Hard", which is every rule above.

- **Easy only**: every row is Easy, 3 points each. A MySQL task is Easy when it is one concept on one or two tables.
- **Up to Medium**: no Hard at all. The level still never goes down: about the first third Easy (3 points), the rest Medium (4 to 6 rising). A set of one or two may be all Medium.
- **Up to Hard** (the default): the easy-to-hard ramp of sections 3 and 5, ending on a Hard (8 points) when the set has five or more.

Everything else stays: the blind rule, the variety rule, real problems only, the points adding up on the facts line. Run the check as `node scripts/practice-tools.mjs check <N> --difficulty easy` (or `medium`), which fails while any row is harder than that, next to `--time-box` when the user chose one too.

## 10. LLD and HLD: designing the problems

An LLD or HLD session is a set of design problems. A program cannot mark a design, so the user says when a problem is Solved, and Claude reviews their approach on request: it reads the user's work next to the `<!-- rubric ... -->` comment you write, which is why the rubric must be good.

- Size: LLD 1 to 6 problems, 30 minutes each; HLD 1 to 4 problems, 45 minutes each. Easy to hard, with the same points as the other kinds: Easy 3, Medium 4 to 6 rising, Hard 8 (or the difficulty the user chose, section 9).
- Not rehearsed: every problem is a different, specific, realistic system, not the first example anyone would think of for the topic, and none repeated from a past LLD or HLD session (the `pool` command lists them, and `check` fails a title that names the same thing in other words). The setting of each problem is the draw's (section 2a): invent the system inside it. Do not use a fixed list of systems.
- LLD, what to ask: a small system whose classes, interfaces and rules can be designed in about 30 minutes. Easy is one cluster of entities with no concurrency; Medium needs a pattern to absorb a stated change, or concurrency; Hard has several rules that interact, concurrency, and a change to absorb. Say what the design must handle and what it must produce (the classes and interfaces with their responsibilities, a class sketch, the key method signatures or code of the core flow). Never name a design pattern in the title or the statement.
- HLD, what to ask: a system whose architecture can be designed in about 45 minutes. Give the scale in words or numbers (users, requests, data size) or say the candidate must estimate them, and say what must be produced (requirements and numbers, the API, the data model, the architecture on the whiteboard, the main trade-offs). Never name the technology the answer needs (no "use a queue", "shard it", "add a cache").
- The statement is markdown: a short scenario, then a bullet list of requirements, then "What to produce". Name no technique.
- The rubric is for the review only and the user never sees it. It lists what a strong answer covers, as short items: for LLD the entities and responsibilities, the relationships, the interfaces, the patterns that fit and why, concurrency and error handling, how it absorbs the stated change, and the common mistakes; for HLD the requirements and numbers, the API, the data model and storage choice, the components and the flow of a request, how it scales and fails (caching, queues, sharding, replication, consistency), the bottlenecks, the trade-offs, and two or three follow-up questions an interviewer would ask. Patterns and technologies may be named here.

## 11. LLD and HLD: the note

````markdown
# 14. Practice 14: LLD, two design problems, easy to medium

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Parking garage with reserved bays | Easy | 3 | | | Not started |
| Q2 | Ticket queue for a support desk | Medium | 5 | | | Not started |

**Practice day: 2026-12-18.** Time box: 1 hour in total, 8 points.

## Q1. Parking garage with reserved bays

A garage has several floors, and each floor has bays of different sizes. Some bays are reserved for monthly pass holders.

- A car is assigned the nearest free bay it fits, and the driver gets a ticket.
- On exit the fee is worked out from the time spent.
- Reserved bays are only given to pass holders.

What to produce: the classes and interfaces with their responsibilities, a class sketch, and the code of the entry and exit flow.

<!-- rubric
Entities: Garage, Floor, Bay, Vehicle, Ticket, PassHolder. Bay size and vehicle size compare through one rule, not an if-chain.
A fee policy behind an interface so pricing can change. Reserved bays are a property of the bay, checked on assignment.
Mistakes: one class that does everything; a vehicle subclass per type with no behaviour of its own; no ticket entity.
Follow-ups: two cars arrive at once for the last bay; a new vehicle type; hourly and daily pricing.
-->

## Q2. Ticket queue for a support desk

...
````

- Title: `# <N>. Practice <N>: LLD, <short description>` (or `HLD`), the same N as the file name.
- The table has a `Task` column, as in a MySQL note. Rows are Q1, Q2, ... in order, and every Status starts as `Not started`.
- Facts line: `Practice day:` is today. `Time box: <time> in total, <P> points.` with 30 minutes per LLD problem and 45 per HLD problem (or the user's own time box, section 8), and P the sum of the Points column.
- One `## Q<k>. <title>` section per row, in order. Each holds the statement in markdown and the `<!-- rubric ... -->` comment. Nothing else: no solution, no diagram, no code, no `sql schema`.
- Run `node scripts/practice-tools.mjs check <N>`: it checks the title, the time box, the points, the statements, the rubrics and that no problem repeats a past one. It never needs MySQL for these two kinds.

## 12. Never

- Edit `lib/problems.ts`, `content/progress.json`, another practice note, or any code.
- Change a Status, a Start date or a Start time in a practice note: the Practice page and the LeetCode sync do that.
- Reuse a problem or a task from a past session, or a DSA problem the user has solved.
- Choose the patterns, problems, kinds of query or settings yourself instead of using the draw, or run `pool` again to get a draw you like better.
- Put solutions, code or the type of a problem in a DSA note or in the reply. (A MySQL note holds its reference query, hidden in the comment, and nothing else about technique; an LLD or HLD note holds its rubric, hidden in the comment, and no design.)
