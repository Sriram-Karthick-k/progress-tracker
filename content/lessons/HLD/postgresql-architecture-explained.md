A database like PostgreSQL is a few cooperating processes around one block of shared memory, and every design choice in it buys speed or safety at a price you should be able to name.

> [!TIP]
> - The **postmaster** forks one **backend process** per connection, and a query flows through **parser, planner, executor** over 8 KB pages in **shared buffers**.
> - **MVCC** never edits a row in place: old and new **tuple versions** (xmin and xmax) let readers skip writers, and **vacuum** cleans up the dead ones.
> - **WAL first**: log the change, flush only the log at commit, and let **checkpoints** plus replay restore committed work. **Streaming replication** ships the same WAL to standbys.

## PostgreSQL at a glance

```mermaid
mindmap
  root((PostgreSQL))
    Processes
      Postmaster
      Backend per connection
      Pooler PgBouncer
    Query and memory
      Parser planner executor
      Shared buffers
      8 KB pages
    Versions and log
      MVCC xmin xmax
      Vacuum
      WAL and checkpoint
    Indexes and copies
      B-tree default
      Other index types
      Streaming replication
```

The four branches are the four questions: who runs my query, how is it versioned and made durable, how is it found fast, and how is it copied.

## The big picture

```mermaid
flowchart TD
    C([Client]):::app -->|"1 connect on 5432"| P[Postmaster]:::app
    P -->|"2 fork"| B[Backend process]:::app
    B ==>|"3 read and write pages"| SB[(Shared buffers)]:::store
    B ==>|"4 append record"| W[(WAL)]:::db
    SB -.->|"5 flushed later"| D[(Data files)]:::db
    W -.->|"6 streamed"| S[Standby]:::good
    H[Checkpointer and helpers]:::warn -.-> SB
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
```

Backends touch memory and the log on the hot path, while data files are updated lazily by helpers and the standby is fed from the log.

Postgres is a **family of processes around one block of shared memory**, with files on disk underneath. First place each part, then follow one write and one read through them.

## How it works: one write

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant B as Backend
    participant M as Shared buffers
    participant W as WAL on disk
    C->>B: UPDATE balance
    B->>M: change the page in memory
    B->>W: append a WAL record
    C->>B: COMMIT
    B->>W: flush the log only
    B-->>C: committed
```

The data file is not written at commit; only one fast sequential log write is.

1. The backend changes the page in **shared buffers**, which makes it dirty.
2. It appends a record describing the change to the **write-ahead log**.
3. At commit only the log is flushed, as one sequential write.
4. The data file is updated later by a checkpoint or the background writer, which keeps commits quick.

## Processes: one backend per connection

The **postmaster** listens on port **5432** and forks a new **backend process** for every client.

| Effect | Meaning |
|---|---|
| Good | A crash is isolated to one connection |
| Cost | 1,000 connections = 1,000 processes |
| Fix | A pooler such as **PgBouncer** shares few backends among many clients |

## Query pipeline: parser, planner, executor

The query text meets three stages in order.

| Stage | Job |
|---|---|
| Parser | Checks syntax and builds a tree |
| Planner | Estimates costs and picks the cheapest plan |
| Executor | Runs the plan and sends rows back |

Example: find one id in a table of 1,000,000 rows. A full scan has an estimated cost near **20,000**, and the index path costs about **8**, so the planner picks the index (about $20{,}000 \div 8 = 2{,}500$ times cheaper). It decides from **statistics that ANALYZE collects**, so stale statistics mean bad plans.

```sql
EXPLAIN SELECT * FROM accounts WHERE id = 42;
ANALYZE accounts;
```

## Memory: shared buffers, OS cache, disk

Data lives in **8 KB pages**. A backend looks in shared buffers first, then asks the operating system, whose page cache may already hold the page, and only then reads the disk. So a hot page can sit in memory **twice**: once in shared buffers and once in the OS cache.

## The read path

```mermaid
flowchart TD
    Q[Backend needs a page]:::app --> A{"In shared buffers?"}
    A -->|"hit"| T[Check tuples against snapshot]:::good
    A -->|"miss"| O{"In OS page cache?"}
    O -->|"yes"| L[Load page into buffers]:::store
    O -->|"no"| K[(Read from disk)]:::db
    K --> L
    L --> T
    T --> R([Return visible rows]):::app
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
```

Loading the page comes first; visibility is checked per tuple afterwards, and only visible tuples are returned.

## MVCC: versions instead of edits

Postgres **never edits a row in place**. An update writes a new tuple and stamps the old one with the id of the transaction that replaced it (**xmax**); the new tuple carries the creator's id (**xmin**).

```mermaid
flowchart TD
    V1["Old tuple<br/>balance 100<br/>xmax 105"]:::warn
    V2["New tuple<br/>balance 150<br/>xmin 105"]:::good
    T104([Txn 104]):::app -->|"sees"| V1
    T106([Txn 106]):::app -->|"sees"| V2
    V1 -.->|"replaced by"| V2
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

Both versions exist at once, and each transaction reads the one its snapshot allows.

Each transaction takes a **snapshot**. Transaction 105 changes a balance from 100 to 150. Transaction 104 started before 105 committed, so it still sees **100**. Transaction 106 started afterwards and sees **150**. **Readers never wait for writers.**

## Vacuum: reclaiming dead versions

Dead tuples pile up, waste space and slow scans. **Vacuum** removes versions that no running transaction can still see and frees those slots for reuse. **Autovacuum** runs it for you and also **freezes old transaction ids** so the id counter never wraps around.

## WAL, checkpoints and crash recovery

The rule is **log first, data later**. A **checkpoint** writes every dirty page to the data files and notes it in the log.

Example: the server crashes four minutes after a checkpoint. Recovery starts at that checkpoint and **replays four minutes of log**. Committed work comes back, and half-finished work does not.

| Piece | Role |
|---|---|
| WAL | Sequential record of every change, flushed at commit |
| Checkpoint | Bounds how much log must be replayed |
| Replay | Rebuilds committed changes after a crash |

## The four helper processes

| Helper | Job |
|---|---|
| Checkpointer | Flushes dirty pages at checkpoints |
| Background writer | Trickles some dirty pages out earlier |
| WAL writer | Flushes the log |
| Autovacuum | Cleans dead tuples |

## Indexes: B-tree first

A **B-tree** keeps keys sorted across pages. To find 50, read the root, see that 50 lies between 30 and 60, and follow the middle child. A tree over a million keys is only about **three levels deep**, so a lookup is $O(\log n)$.

```mermaid
flowchart TD
    A{"Equality or range on plain values?"}:::warn -->|"yes"| B[B-tree default]:::good
    A -->|"no"| C{"Arrays, JSON or text?"}:::warn
    C -->|"yes"| G[GIN]:::app
    C -->|"no"| D{"Geometry?"}:::warn
    D -->|"yes"| GI[GiST]:::app
    D -->|"no"| E{"Huge table in order?"}:::warn
    E -->|"yes"| BR[BRIN]:::app
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

Start at B-tree and move down only when the data shape demands it.

| Index | Use it for |
|---|---|
| B-tree | Default; equality and ranges |
| Hash | Equality only |
| GIN | Arrays, JSON, full text |
| GiST | Geometry |
| BRIN | Tiny summaries for huge ordered tables |

**Every index slows writes**, because each insert or update must maintain it.

## Streaming replication

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant P as Primary
    participant S as Standby
    C->>P: write and commit
    P->>P: append and flush WAL
    P-->>C: committed
    P->>S: stream WAL records
    S->>S: replay to stay exact
```

Shown here is the asynchronous case, where the client is answered before the standby has the record.

A **standby** streams WAL records from the primary and replays them to stay an exact copy, and it can serve **read-only queries**.

| Mode | Speed | Risk |
|---|---|---|
| Asynchronous | Fastest | May lose the last commits on failover, and the replica lags |
| Synchronous | Slower | Waits for the standby, so no committed loss |

## Every choice has a price

| Design choice | Cost | Fix |
|---|---|---|
| Process per connection | Thousands of processes | Pooler (PgBouncer) |
| Versioned tuples | Dead tuples | Vacuum and autovacuum |
| Lazy data-file writes | Write bursts at checkpoints | Tune checkpoints, background writer |
| Asynchronous replicas | Lag, possible loss | Synchronous replication |
| Indexes | Slower writes | Add only the ones you need |

## Pitfalls

> [!WARNING]
> **Do not open thousands of direct connections.** Each one is a full process, so memory and scheduling cost grow with the count; put PgBouncer in front.

> [!WARNING]
> **Do not leave long transactions open.** Vacuum can only remove versions that no running transaction can still see, so an old snapshot keeps dead tuples alive and scans slow down.

> [!CAUTION]
> **Asynchronous failover can lose the last commits.** The standby may not have replayed them yet; use synchronous replication when that loss is unacceptable.

| Symptom | Likely cause → fix |
|---|---|
| Planner picks a full scan on a big table | Stale statistics → run ANALYZE |
| Table and scans keep growing | Dead tuples not reclaimed → check autovacuum and long transactions |
| Periodic write spikes | Checkpoint bursts → spread out dirty page flushing |
| Writes slow after adding indexes | Each index is maintained on write → drop unused ones |

## Interview questions

<details>
<summary>An app opens 1,000 connections to Postgres and the server struggles. Why, and what do you do?</summary>

The postmaster forks one backend process per connection, so 1,000 connections means 1,000 processes competing for memory and CPU. Put a pooler such as PgBouncer between the app and the database so many clients share a small set of backends.
</details>

<details>
<summary>Transaction 104 started before transaction 105 committed a balance change from 100 to 150. What does 104 read, and does it block?</summary>

It reads 100 and does not block. The update wrote a new tuple and stamped the old one with xmax 105, and 104's snapshot still sees the old version. Transaction 106, started later, sees 150. That is MVCC: readers never wait for writers.
</details>

<details>
<summary>The server crashes four minutes after the last checkpoint. What is lost?</summary>

No committed work. At commit the WAL was flushed, so recovery starts at the checkpoint and replays four minutes of log, restoring committed changes. Half-finished transactions are not restored. The cost of a shorter replay is more frequent checkpoints and their write bursts.
</details>

<details>
<summary>A table lookup by id on 1,000,000 rows does a full scan with cost about 20,000 though an index costing about 8 exists. What do you check?</summary>

The planner chooses from statistics collected by ANALYZE, so check whether they are stale and run ANALYZE. Also confirm the index is on the queried column and of a type that supports the operator, such as B-tree for equality.
</details>

<details>
<summary>Your primary dies and the promoted asynchronous standby is missing the last few commits. Why, and how do you prevent it?</summary>

With asynchronous replication the primary answers the client after flushing its own WAL, without waiting for the standby to receive or replay it. Commits still in flight are lost on failover. Use synchronous replication, which waits for the standby, accepting slower commits.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| One backend process per connection | It isolates crashes but needs a pooler at thousands of connections |
| Query path is parser, planner, executor | The planner picks the cheapest plan from ANALYZE statistics |
| MVCC keeps old and new tuples (xmin, xmax) | Readers never block writers |
| Vacuum is mandatory housekeeping | Dead tuples waste space and slow scans, and old ids must be frozen |
| WAL is written before data files | Commit flushes one sequential log, and checkpoint plus replay restores committed work |
| B-tree is the default index, WAL streams to standbys | It handles equality and ranges, and standbys replay WAL to serve reads |
