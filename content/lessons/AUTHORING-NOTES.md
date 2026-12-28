# Writing the notes of a video lesson

The notes are the README of a lesson: what a developer reads to revise the lesson later **without watching the video again**. They sit under the video on the lesson page and are drawn like a Notebook note (diagrams, tables, callouts, code, click-to-reveal questions). The bar: someone with ten minutes before an interview learns the whole lesson from them, and still understands them in six months. **Picture first, then words.** A wall of bullets is a failed note even if every bullet is right.

## What you send back

Only the notes, as markdown, starting with the opening sentence. No `# Title` line (the page has the title), no text before or after, and the notes are not wrapped in a code fence.

Everything the video teaches is in them, in the same order, but denser: the names, the numbers, the trade-offs. Every fact and every number comes from the lesson or is a well-known truth about the same topic. Never invent a figure; when the lesson works an example, use its numbers.

## The shape

Use these parts in this order and skip one only when the lesson has nothing for it. Each part is a `##` heading, except the first two.

1. **The hook**: one or two sentences with the single idea that frames everything.
2. **The TL;DR**: a `> [!TIP]` callout with 3 bullets, the 30-second answer to "explain this". Bold the key terms. Only one TL;DR.
3. **`## <Topic> at a glance`**: a `mindmap` of the whole lesson.
4. **`## The big picture`**: a colour-coded `flowchart TD` of the moving parts, then one paragraph.
5. **`## How it works`**: a `sequenceDiagram` with `autonumber` of the core flow, then the numbered steps in words. If the lesson has several flows, one per heading.
6. **One `##` section per idea the video teaches**, in the video's order, each with a short explanation and, where it helps, a diagram, a table or a small code block. A trade-off between options is a comparison table. A "which one do I pick" is a `flowchart TD` with `{diamond}` questions.
7. **`## Pitfalls`**: `> [!WARNING]` or `> [!CAUTION]` callouts, each starting with a bold one-line rule, then why. A symptom → fix table when there are several.
8. **`## Interview questions`**: 4 to 6 `<details>` cards (below).
9. **`## Key takeaways`**: a table with the columns *Remember* and *Because*, 4 to 6 rows.

Length: 120 to 250 lines, 4 to 8 diagrams. Each diagram is followed by one sentence saying what to notice.

## Diagrams: Mermaid

Draw with ` ```mermaid ` fences. Use only these types: `flowchart`, `sequenceDiagram`, `mindmap`, `stateDiagram-v2`, `erDiagram`, `classDiagram`, `timeline`, `quadrantChart`. Nothing else (no `architecture-beta`, `C4`, `gitGraph`, `block`, `sankey`).

| The lesson explains | Use |
|---|---|
| The whole topic and its parts | `mindmap` |
| Components and what talks to what | `flowchart TD` with colours |
| A request or a call over time | `sequenceDiagram` with `autonumber` |
| Which option to pick | `flowchart TD` with `{diamond}` questions |
| A lifecycle or states | `stateDiagram-v2` |
| A data model | `erDiagram` |
| Phases or history | `timeline` |
| A two-axis trade-off | `quadrantChart` |

**Rules.** One idea per diagram, at most 12 nodes, labels of at most 5 words. Write for a phone: at most 4 participants in a sequence diagram (alias them: `participant S as Service`), `flowchart TD` and not `LR`, at most 3 nodes side by side, a mindmap with at most 4 branches of 3 leaves. Never put a diagram inside `<details>`.

**Colour means something.** Use exactly these classes, and apply them with `:::name`:

```mermaid
flowchart TD
    C([Client]):::app --> S[Service]:::app
    S --> K[(Cache)]:::store
    S --> D[(Database)]:::db
    S --> G[Recommended path]:::good
    S --> W[Careful here]:::warn
    S --> X[Failure path]:::bad
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef bad   fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

Green is recommended, red is failure, orange is a data store, indigo is the application. Number the flow on the edges: `-->|1 lookup|`. `-.->` is async or optional, `==>` the hot path.

**The mistakes that break a diagram** (a broken diagram shows as source code instead of a picture, so check each one):
- Any label with punctuation (parentheses, brackets, braces, colons, semicolons, `#`, `/`, `<`, `>`, `&`, quotes) goes in double quotes: `A["Cache (Redis)"]`, `-->|"1 · lookup"|`, `subgraph R["Region A"]`.
- A line break inside a label is `<br/>`, and the label is quoted.
- Never use `end` as a node id (use `done`) and never start an id with a digit.
- In a sequence diagram a message has no semicolon and no `#`; dashed `-->>` is a return, solid `->>` a call.
- A mindmap is made by indentation only. The root is `root((Topic))`; leaves are plain words with no parentheses or colons.
- `classDef` lines come after the nodes, and every class you apply is defined.

## Text, tables, callouts, code

- **Bold** the one to three terms per paragraph the reader should remember. Paragraphs of at most 4 lines.
- A table for anything with two or more options and two or more attributes.
- Callouts start with a marker line: `> [!TIP]` (the TL;DR and real shortcuts), `> [!IMPORTANT]` (a rule that changes the outcome), `> [!WARNING]` (a trap under specific conditions), `> [!CAUTION]` (data loss or production breakage), `> [!NOTE]` (a rare aside). Start the body with a **bold one-line rule**, then the why.
- Code only when the lesson has some, always language-tagged (` ```sql `, ` ```java `, ` ```bash `), the least that proves the point, real and runnable.
- Numbers and costs: write the arithmetic out (`10,000 reads/s ÷ 50 per server = 200 servers`). Maths is `$O(\log n)$` inline.
- **Interview questions** are `<details>` cards: a concrete scenario (a request, a symptom, a number) and "what happens and why", never "what is X". The answer names the mechanism and ends with the fix, 2 to 6 sentences. Leave a blank line after `</summary>`, and write generics as `List&lt;T&gt;` inside the summary.

```markdown
<details>
<summary>A hot key takes one cache node down at 50,000 reads a second. What do you do?</summary>

Split the key's load: keep a short-lived copy of the value in each app server, or store the key under several suffixed names and pick one at random. Either way one node no longer sees every read.
</details>
```

Do not use raw HTML other than `<details>`, `<summary>` and `<br/>`.

## A complete small example

````markdown
A cache is a bet that most reads ask for the same few things, and it pays only while that stays true.

> [!TIP]
> - **Cache-aside**: the app reads the cache first and fills it from the database on a miss.
> - A hit costs about 1 ms and a miss about 20 ms, so the **hit ratio** sets the average.
> - **Delete on write**, never update, or two writers can leave an old value behind.

## Caching at a glance

```mermaid
mindmap
  root((Caching))
    Patterns
      Cache-aside
      Write-through
    Risks
      Stale data
      Stampede
    Numbers
      Hit ratio
      TTL
```

The three branches are the three questions to answer: how it fills, what goes wrong, how to measure it.

## The big picture

```mermaid
flowchart TD
    A([App]):::app -->|1 read| K[(Cache)]:::store
    K -->|2 miss| A
    A -->|3 load| D[(Database)]:::db
    A -->|4 fill| K
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

The database is only touched on a miss; every number on an edge is the order of the steps.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant A as App
    participant K as Cache
    participant D as Database
    A->>K: GET user:42
    K-->>A: miss
    A->>D: SELECT the row
    D-->>A: row
    A->>K: SET user:42 with a TTL
```

With a hit ratio of 90 percent the average read is $0.9 \times 1 + 0.1 \times 20 = 2.9$ ms.

## Pitfalls

> [!WARNING]
> **Delete the key on a write, do not update it.** Two writers can interleave so the older value lands last and stays until the TTL runs out.

## Interview questions

<details>
<summary>Checkout shows an old price for 10 minutes after a price change. Where do you look?</summary>

The TTL of the cached price and whether the price update deletes the key. With cache-aside the writer must delete `price:{id}` after the commit; otherwise the old value lives until the TTL expires.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Delete on write | An update can be overtaken by an older write |
| Watch the hit ratio | The average latency is mostly the miss rate |
| Set a TTL on everything | It bounds how long a mistake can last |
````

<!-- humans -->

## For people

This file is the instruction a model follows when a lesson gets its notes: everything above the line `humans` is sent, together with `content/prompts/lessons/notes.md`. Edit it to change how notes are written; the next notes use it at once. The Mermaid parser checks every diagram (`scripts/lessons/mermaid-check.mjs`), the model fixes the ones that fail, and a diagram that still fails is left out, so a page never shows diagram source.
