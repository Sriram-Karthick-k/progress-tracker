Event sourcing treats the database as a diary, not a scoreboard: you record what happened, and the current state is whatever you get by reading the diary from the start.

> [!TIP]
> - **Event sourcing** stores every change as an immutable event in an **append-only log**; the current state is rebuilt by **replaying** events.
> - **Snapshots** keep replay short, and **projections** build **read models** (a Postgres table, a search index) so reads never replay anything.
> - **Optimistic version checks** stop two writers clashing, and the price is **lagging reads**, **schemas that live forever** and a **log that only grows**.

## Event sourcing at a glance

```mermaid
mindmap
  root((Event sourcing))
    Write side
      Command
      Aggregate
      Append only log
    Read side
      Snapshot
      Projection
      Read model
    Safety
      Version check
      Retry on conflict
      Audit trail
    Price
      Lagging reads
      Schemas live forever
      Log only grows
```

The four branches are the four questions to answer: how you write, how you read, how you stay safe, and what it costs.

## The big picture

```mermaid
flowchart TD
    C([Client]):::app -->|"1 command"| A[Aggregate]:::app
    A ==>|"2 append event"| L[(Event log)]:::db
    L -.->|"3 publish"| P[Projection]:::app
    P -.->|"4 update"| R[(Read model)]:::store
    C -->|"5 query"| R
    L -.->|"snapshot every N"| S[(Snapshot)]:::store
    S -.->|"load first"| A
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

Writes go through the aggregate into the log, while reads go to a read model; the snapshot and the read model are only copies of the log.

A normal database keeps the **latest state** only. When a balance drops from 100 to 70 the old value is overwritten and nobody can say why. Event sourcing flips this: store every change, never edit, and only append.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as Aggregate
    participant E as Event store
    participant P as Projection
    C->>A: command withdraw 30
    A->>E: load events for the stream
    E-->>A: events so far
    A->>A: check rules on current state
    A->>E: append Withdrawn 30
    E-->>P: publish the event
    P->>P: update the read model
```

The command can be rejected at the rules check; only an accepted command produces an event.

1. The client sends a **command**, a request such as "withdraw 30".
2. The **aggregate** rebuilds its current state from the stream (snapshot plus later events).
3. It checks the business rules against that state.
4. It appends **one event** to the store, a fact in the past such as `Withdrawn 30`.
5. The event is **published**, and projections pick it up.

## Events are immutable facts

Each event is a fact about the past, with a **number that fixes its place** in the stream. Nothing is edited or deleted; a mistake is fixed by appending a new event that corrects it.

| Command | Event |
|---|---|
| A request, can be refused | A fact, already happened |
| Present tense: withdraw 30 | Past tense: Withdrawn 30 |
| May produce zero or one event | Stored forever |

## Rebuilding state by replay

The current balance is a fold over the events, starting from zero.

| Version | Event | Balance after |
|---|---|---|
| 1 | AccountOpened | 0 |
| 2 | Deposited 100 | 100 |
| 3 | Withdrawn 30 | 70 |
| 4 | Deposited 50 | 120 |

Replay: $0 + 100 - 30 + 50 = 120$. The overwrite-style database would only ever show the final 120.

## Snapshots keep replay short

```mermaid
flowchart TD
    A([Read aggregate]):::app --> Q{"Snapshot exists?"}
    Q -->|yes| S[(Snapshot at 9,000)]:::store
    Q -->|no| F[Replay from event 1]:::bad
    S --> R[Replay events 9,001 to 10,000]:::good
    R --> D([Current state]):::app
    F --> D
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef bad   fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

With a snapshot at event 9,000 only $10,000 - 9,000 = 1,000$ events are replayed, ten times fewer than 10,000.

Take a snapshot **every few thousand events**. It is purely an optimisation: delete it and the log can rebuild it.

## Projections and read models (CQRS)

Reading never replays anything. **Projections** listen to the event stream and build **read models**, each shaped for its own queries. This is the read side of **CQRS** (separate models for commands and queries).

| Read model | Built for | Example |
|---|---|---|
| Postgres balance table | Lookups by account | Show the balance |
| Search index | Free-text search | Find orders by customer |

The events usually travel over a broker such as **Kafka**, and several projections can read the same stream independently.

## Time travel and audit

Because nothing is lost, you can **replay up to any point**. Stop after event 2 and the balance was 100. That gives a free **audit trail**: who did what, in what order, and why the balance is what it is.

## Concurrent writers: optimistic version checks

```mermaid
sequenceDiagram
    autonumber
    participant W1 as Writer 1
    participant E as Event store
    participant W2 as Writer 2
    W1->>E: append, expect version 4
    W2->>E: append, expect version 4
    E-->>W1: accepted, now version 5
    E-->>W2: conflict
    W2->>E: reload the stream
    W2->>E: append, expect version 5
```

Both writers read version 4, but the store accepts only the first append and the loser must reload before retrying.

Each writer says which **version it expects** the stream to be at. The store accepts only the first one. The loser gets a conflict, **reloads**, re-checks the rules against the new state, and tries again. No locks are held while the command is being decided.

## The price

| Cost | What happens | Mitigation |
|---|---|---|
| **Lagging read models** | A query right after a write may show old data | Accept eventual consistency or read your own write from the log |
| **Schemas live forever** | Old event shapes must still be readable | Version events, add fields, upcast old ones |
| **Log only grows** | Storage and replay time increase | Snapshots for speed |

The **event log is the source of truth**. Snapshots and read models are only copies and can be rebuilt from the log at any time.

## When to use it

```mermaid
flowchart TD
    Q1{"Does history matter?"} -->|no| N[Plain CRUD]:::good
    Q1 -->|yes| Q2{"Ledger, orders, payments?"}
    Q2 -->|yes| Y[Event sourcing]:::good
    Q2 -->|no| Q3{"Need audit or replay?"}
    Q3 -->|yes| Y
    Q3 -->|no| N
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
```

Use it for **ledgers, orders and payments**. Skip it for **simple settings or content pages**, where the extra machinery buys nothing.

## Pitfalls

> [!WARNING]
> **Never edit or delete an event.** The log is the source of truth; to fix a mistake, append a compensating event, otherwise replays and audits no longer agree.

> [!WARNING]
> **Do not treat read models as the truth.** They lag behind the log, so a check made against a read model can be stale; decide commands from the aggregate's own stream.

> [!CAUTION]
> **Design event schemas as if they live forever.** Old events must be supported for good, so a careless rename or removal breaks replay of history.

| Symptom | Fix |
|---|---|
| Reads get slower as an account ages | Add snapshots, for example at event 9,000 |
| Conflict error on append | Reload the stream and retry the command |
| Read model is wrong or corrupted | Rebuild it by replaying the log |
| Screen shows old data just after a write | Expect lag, or read from the log |

## Interview questions

<details>
<summary>An account has 10,000 events and every read takes too long. What do you do?</summary>

Each read replays all 10,000 events to rebuild the state. Save a snapshot, for example at event 9,000, and load it first so only 1,000 events are replayed. Better still, serve queries from a projection so ordinary reads replay nothing.
</details>

<details>
<summary>Two requests both withdraw from the same account at the same moment. What happens?</summary>

Both load the stream at the same version and try to append with that expected version. The store accepts only the first; the second gets a conflict. It reloads, re-checks the rules against the new balance, and retries, or is rejected if funds are now too low.
</details>

<details>
<summary>A user pays, then the order page still shows "unpaid" for a second. Is that a bug?</summary>

Usually not. The read model is built by a projection that consumes published events, so it lags behind the log. It is eventually consistent. Fix it by showing a pending state, or by reading from the aggregate's stream when you need the latest truth.
</details>

<details>
<summary>The search index was built with a bug and holds wrong data. How do you repair it?</summary>

Fix the projection code, drop the index, and replay the event log through it. Read models are only copies, and the log is the source of truth, so nothing is lost.
</details>

<details>
<summary>Support asks what the balance was after the second event and why it changed later. Can you answer?</summary>

Yes. Replay the stream up to event 2 and the balance is 100, then read the later events to see each change. An overwrite-style database cannot do this, because the old values are gone.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Store events, not state | Overwriting loses the reason for every change |
| The log is the source of truth | Snapshots and read models can be rebuilt from it |
| Snapshot every few thousand events | Replay drops from 10,000 to 1,000 events |
| Reads come from projections | Read models are shaped per query and need no replay |
| Use expected versions on append | The loser gets a conflict, reloads and retries |
| Use it where history matters | Lag, eternal schemas and growth are not worth it for simple settings |
