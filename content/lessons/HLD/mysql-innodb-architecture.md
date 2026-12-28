MySQL is two programs stacked together: a server layer that understands SQL, and a storage engine (InnoDB) that owns the rows, the locks and the durability.

> [!TIP]
> - The **server layer** (connections, parser, optimizer, executor) calls a **handler interface**. **InnoDB**, the default engine, stores a 16 KB-page **clustered B+ tree** cached in the **buffer pool**.
> - **Row locks** stop conflicting writers. **MVCC** (undo log plus read view) lets readers see a consistent version without blocking.
> - A write changes the page in memory and appends to the **redo log**. The **doublewrite buffer** and crash recovery keep it durable. The **binlog**, tied to redo by **two phase commit**, feeds replicas.

## MySQL and InnoDB at a glance

```mermaid
mindmap
  root((MySQL InnoDB))
    Architecture
      Server layer
      Storage engines
      Handler interface
    Storage
      Buffer pool
      Clustered B+ tree
      Secondary indexes
    Concurrency
      Row locks
      MVCC and undo
      Isolation levels
    Durability
      Redo log
      Doublewrite buffer
      Binlog and replicas
```

The four branches are the four questions: how it is built, where data lives, how concurrent users coexist, how data survives a crash.

## The big picture

```mermaid
flowchart TD
    C([Client]):::app -->|1 SQL| P[Parser]:::app
    P -->|2 tree| O[Optimizer]:::app
    O -->|3 plan| E[Executor]:::app
    E ==>|4 handler calls| B[(Buffer pool)]:::store
    B -.->|5 miss or flush| F[(Data files)]:::db
    B -->|6 append| R[(Redo log)]:::db
    E -->|7 on commit| L[(Binlog)]:::db
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

Everything above the buffer pool is the server layer and knows nothing about files. Everything from the buffer pool down is InnoDB, and the binlog is the one log that belongs to the server layer.

The **server layer** understands SQL. Row storage is handed to a **storage engine**, and InnoDB keeps everything on disk.

## How it works: a read

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant S as Server layer
    participant I as InnoDB
    participant D as Disk
    C->>S: SELECT by id
    S->>I: handler call for the row
    I->>I: look in buffer pool
    I->>D: miss, read 16 KB page
    D-->>I: page, kept in pool
    I->>I: read view picks version
    I-->>S: row
    S-->>C: result
```

The disk is only touched on a buffer pool miss, and the read view decides which version of the row the caller may see.

1. The executor asks the engine for a row.
2. InnoDB asks the **buffer pool** for the page first.
3. On a miss it reads the **16 KB** page from disk and keeps it.
4. The **read view** picks the row version this transaction may see.

## The server layer

Every client connection gets its **own thread** inside the server. That is simple, but 10,000 connections mean 10,000 threads, so a **connection pool or a proxy** keeps the count low.

| Component | Job |
|---|---|
| Parser | Checks the SQL and builds a tree |
| Optimizer | Picks the cheapest plan from **index statistics** |
| Executor | Runs the plan by asking the engine for rows |

The executor never touches files. It calls a small **handler interface**, so any storage engine behind it can answer. InnoDB is the default because it supports **transactions, row locks and crash recovery**.

## The buffer pool

InnoDB caches data and index pages in RAM, in **16 KB pages**. A **least recently used** list evicts cold pages. A changed page not yet written to disk is **dirty**.

$128\text{ MB} \div 16\text{ KB} = 131{,}072 \div 16 = 8{,}192$ pages in a 128 MB pool.

## Clustered index and secondary indexes

In InnoDB **the table is the primary key index**: a B+ tree whose leaf pages hold the **whole row**, sorted by primary key. A lookup by id walks a few levels, $O(\log n)$, and lands on the row.

A **secondary index** is another tree sorted by the indexed column. Its leaves store the **primary key**, not the row.

```mermaid
flowchart TD
    Q([WHERE email = x]):::app -->|1 walk| S[("Secondary index")]:::store
    S -->|"2 leaf gives primary key"| K[("Clustered index")]:::db
    K -->|"3 leaf holds full row"| R[Row returned]:::good
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
```

A secondary lookup is two tree walks. Because every secondary index repeats the primary key, a **short primary key keeps every secondary index small**.

## Row locks

InnoDB locks **individual index records**, not the whole table. The first transaction to update row 20 holds its lock, so a second one on row 20 **waits**, while a transaction on row 30 carries on. Locks are released at **commit**.

## MVCC: undo log and read view

An update keeps the **old value in the undo log** and links the new row back to it, forming a version chain. A reader with a **read view** skips versions from transactions that were still active when the view was taken.

Example: transaction 30 updated a row and is still active. The reader skips that version, follows the chain and gets **80**. So **readers never block writers**, and writers never block readers.

## Isolation levels

| Level | Dirty read | Non-repeatable read | Phantom |
|---|---|---|---|
| Read uncommitted | allowed | allowed | allowed |
| Read committed | stopped | allowed | allowed |
| Repeatable read (**InnoDB default**) | stopped | stopped | mostly stopped by gap locks |
| Serializable | stopped | stopped | stopped, **locks on every read** |

The difference between the two common levels is **when the read view is taken**:

- **Read committed**: a fresh read view for **every statement**, so the second read sees the newly committed value, **50**.
- **Repeatable read**: **one read view** at the first read, kept for the whole transaction, so the second read still returns **80**.

```sql
SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;
SELECT balance FROM accounts WHERE id = 1;  -- 80
-- another session updates balance to 50 and commits
SELECT balance FROM accounts WHERE id = 1;  -- 50 here, 80 under REPEATABLE READ
COMMIT;
```

## How it works: a write and commit

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant I as InnoDB
    participant R as Redo log
    participant D as Data files
    C->>I: UPDATE row
    I->>I: lock row, save old to undo
    I->>I: change page in buffer pool
    I->>R: append to redo buffer
    C->>I: COMMIT
    I->>R: force redo to disk
    R-->>C: committed
    I-->>D: flush dirty pages later
```

Only the redo append is forced at commit; the data file write is deferred and in the background.

This is **write ahead logging**. Nothing reaches the data file during the update, so the write stays fast. The redo write at commit is an **append**, which is cheap. If the server dies, the redo log can **replay** the changes.

## Doublewrite buffer

A 16 KB page is written to disk as several smaller blocks. A crash mid-write can leave a **torn page**, half new and half old, which redo cannot repair because redo assumes a sane page. The **doublewrite buffer** first writes a safe copy of the page in one sequential area, then writes it in place.

## Crash recovery

```mermaid
flowchart TD
    X([Server crash]):::bad -->|1 restart| T[Repair torn pages]:::warn
    T -->|2 doublewrite copy| RE[Replay redo log]:::app
    RE -->|3 from checkpoint| U[Undo uncommitted work]:::app
    U -->|4 done| OK([Consistent]):::good
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef bad  fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

The order matters: repair pages first, then roll forward with redo, then roll back with undo.

## Binary log and two phase commit

The **binary log** lives in the **server layer** and records every committed change as events, whatever the engine. Redo is InnoDB's, binlog is the server's, so they must agree. A commit is a **two phase commit**:

```mermaid
flowchart TD
    A[Prepare in redo]:::app ==>|1| B[Write binlog]:::db
    B ==>|2| C[Commit in redo]:::good
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef db   fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
```

After a crash, a transaction that is prepared and has its binlog event is committed. Otherwise it is rolled back, so the engine and the replicas never disagree.

## Replication

```mermaid
sequenceDiagram
    autonumber
    participant S as Source
    participant IO as Replica IO thread
    participant RL as Relay log
    participant SQ as Replica SQL thread
    S->>S: write events to binlog
    IO->>S: pull new events
    IO->>RL: append to relay log
    SQ->>RL: read next event
    SQ->>SQ: replay the change
```

Replication is **asynchronous by default**, so the source does not wait for the replica and the replica can **lag**.

## Scaling reads

With one source and two replicas, writes go to the source and reads spread across the replicas:

$10{,}000\text{ reads/s} \div 2 = 5{,}000\text{ reads/s}$ per replica.

The cost is **replica lag**. A read that must see a fresh write goes to the **source**.

## Pitfalls

> [!WARNING]
> **Do not give every client its own long-lived connection.** Each connection is a thread, so 10,000 connections mean 10,000 threads. Use a pool or a proxy.

> [!WARNING]
> **Keep the primary key short.** Every secondary index stores the primary key in its leaves, so a wide key is copied into every index and makes them all bigger.

> [!CAUTION]
> **Never trust a replica for read-your-own-write.** Replication is asynchronous, so a user who just saved data may read the old value from a lagging replica. Send that read to the source.

| Symptom | Likely cause | Fix |
|---|---|---|
| Second read in a transaction shows the same old value | Repeatable read keeps one read view | Use read committed or start a new transaction |
| Second read shows a new value mid-transaction | Read committed takes a view per statement | Use repeatable read |
| Saved data missing on next page load | Read hit a lagging replica | Route that read to the source |
| Thousands of idle threads | One thread per connection | Pool or proxy |

## Interview questions

<details>
<summary>A transaction reads a balance of 80, another session commits 50, and the first reads again. It sees 80 on one server and 50 on another. Why?</summary>

The servers use different isolation levels. Under **repeatable read** (the InnoDB default) one read view is taken at the first read and kept, so the second read returns 80. Under **read committed** a fresh read view is taken per statement, so it returns 50. Check `transaction_isolation` and set it to match what the code expects.
</details>

<details>
<summary>The server is killed in the middle of a flush and restarts. How does InnoDB get back to a consistent state?</summary>

First it repairs **torn pages** from the safe copy in the **doublewrite buffer**. Then it replays the **redo log** forward from the last checkpoint, which restores committed changes that never reached the data files. Finally the **undo log** rolls back transactions that never committed.
</details>

<details>
<summary>Commit returns in about a millisecond even though the table is large. Why is it fast, and where is the data?</summary>

At commit only the **redo log** is forced to disk, and that is a sequential append. The changed page sits dirty in the buffer pool and is flushed to the data file later in the background. The data is safe because the redo log can replay it after a crash (write ahead logging).
</details>

<details>
<summary>A query by email takes twice the page reads of a query by id. What is going on, and how can you reduce it?</summary>

The lookup by id walks only the clustered index, whose leaves hold the whole row. The email lookup walks the **secondary index** first, gets the primary key from its leaf, then walks the **clustered index** to the row. That is two tree walks. Keep the primary key short so the secondary index stays small, and use a covering index if the query only needs indexed columns.
</details>

<details>
<summary>A reader runs a long SELECT while a writer updates the same row. Does either wait?</summary>

No. The writer takes a row lock and writes the new version, keeping the old one in the **undo log**. The reader uses its **read view** to skip the uncommitted version and follows the chain to the old value. Only two writers on the same row block each other, and the second waits until the first commits.
</details>

<details>
<summary>You add two replicas to a source taking 10,000 reads a second, and users complain of stale data after saving. What do you do?</summary>

Reads now spread as $10{,}000 \div 2 = 5{,}000$ per replica, but replication is asynchronous, so a replica can lag behind the source's binlog. Send reads that must see a fresh write to the **source**, and keep replicas for reads that tolerate staleness.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| The server layer talks to engines through a handler interface | Any engine can answer, and InnoDB is the default for transactions, row locks and recovery |
| The table is the clustered B+ tree, and secondary indexes store the primary key | Secondary lookups need two walks, and a short primary key keeps indexes small |
| MVCC uses undo logs and read views | Readers see a consistent version without blocking writers |
| Commit forces only the redo log | A sequential append is fast, and redo replays the dirty pages after a crash |
| Recovery order is doublewrite repair, redo, undo | Torn pages must be fixed before redo can be trusted |
| Replicas scale reads but lag | Replication is asynchronous, so fresh reads go to the source |
