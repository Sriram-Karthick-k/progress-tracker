A single model that must be good at both writing and reading ends up mediocre at each, so CQRS gives writes and reads their own model.

> [!TIP]
> - **CQRS** splits **commands** (change state) from **queries** (only read state), each with its own model and often its own database.
> - The write side is **normalized** and enforces the rules. The read side is **denormalized**, so a read is one lookup with no joins. An **event** and a **projector** carry changes across, so reads are **eventually consistent**.
> - Reads scale on their own: 9,000 reads/s ÷ 3 replicas = 3,000 each, while one writer takes 300 writes/s. The cost is two models, event plumbing, **idempotent** projections and stale reads.

## CQRS at a glance

```mermaid
mindmap
  root((CQRS))
    Command side
      Normalized write DB
      Validates rules
      Publishes events
    Query side
      Denormalized read DB
      One lookup
      No business logic
    Sync
      Event bus
      Projector
      Eventual consistency
    Trade-offs
      Two models
      Idempotent projector
      Replay to rebuild
```

The four branches answer: who writes, who reads, how they stay in step, and what it costs.

## The big picture

```mermaid
flowchart TD
    C([Client]):::app -->|"1 command"| W[Command side]:::app
    W -->|"2 write"| WD[(Write DB)]:::db
    W -->|"3 publish event"| B[Event bus]:::warn
    B -.->|"4 deliver"| P[Projector]:::app
    P -->|"5 update"| RD[(Read DB)]:::store
    C -->|"6 query"| Q[Query side]:::app
    Q -->|"7 one lookup"| RD
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
```

Commands and queries never share a path: they only meet through the event bus and the projector, shown as the dashed async hop.

The write database (orange) holds the truth and the rules. The read database (green) is a copy shaped for the screens, so the two sides can be built and scaled differently.

## The problem with one model

Most applications use **one model and one database** for everything. The same service and the same tables save data and show it.

Take a system with 9,000 reads/s and 300 writes/s: 9,000 ÷ 300 = **30 reads for every write**.

| Side | Wants | Why |
|---|---|---|
| Reads | Wide rows, already joined, ready to show | Fast screens, no work at read time |
| Writes | Strict, normalized tables | They protect the business rules |

One model cannot be good at both, and the heavy reads **slow down the writes**.

## The idea: commands and queries

**CQRS** stands for Command Query Responsibility Segregation.

- A **command** changes state (for example *place order*).
- A **query** only reads state (for example *get order*).

Each gets its own path, its own model, and often its own database.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant W as Command side
    participant B as Event bus
    participant P as Projector
    C->>W: place order
    W->>W: validate rules
    W->>W: write to write DB
    W->>B: publish OrderPlaced
    B->>P: deliver event
    P->>P: update read DB
    W-->>C: result
```

The client gets its answer before the read database is updated, which is where staleness comes from.

1. The command arrives at the write side.
2. It is **validated**, then written to the normalized write database.
3. The write side **publishes an event**.
4. The bus stores it durably, so the projector can catch up even after being down for a while.
5. The projector reads the event and **updates the read database**.
6. From then on, queries can see the new order.

## The command side

The command side has its own **write database**, **normalized**, and it keeps the **business rules**. Because it never serves screens, it stays **simple and strict**: validate, then write.

## The query side

The query side has its own **read database**, **denormalized**, built to match exactly what the screens need. A query like *get order* finds **one ready-made row** and returns it. There are **no joins and no business logic**, so it is fast.

| | Command side | Query side |
|---|---|---|
| Does | Changes state | Reads state |
| Schema | Normalized | Denormalized |
| Logic | Validation, business rules | None |
| Cost of an operation | Writes plus an event | One lookup |

## Keeping the sides in sync

The read database knows nothing about new orders until it is told. So: the write side **publishes an event**, a **bus** carries it, and a **projector** listens and updates the read side.

Because the bus stores events durably, a projector that was down can **catch up** when it returns.

## Worked example: an order

An order has 3 items at 20 each.

```mermaid
flowchart TD
    O[(1 order row)]:::db --> E[OrderPlaced event]:::warn
    I[(3 item rows)]:::db --> E
    E --> P[Projector]:::app
    P -->|"3 × 20 = 60"| D[(1 order document)]:::store
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
```

The write side keeps one order row plus three item rows, while the read side holds one finished document.

The projector **precomputes the total** (3 × 20 = 60) and stores it, so a query does no joins and no arithmetic.

## The catch: eventual consistency

Between the write and the projector update, the read database is **stale**. This is **eventual consistency**. The lesson assumes about **200 ms** of delay.

| Fix | How it helps |
|---|---|
| Return the result in the **command response** | The screen shows the new order without querying |
| **Read from the write side** right after a write | You see your own write at once |

## Scaling the sides independently

```mermaid
flowchart TD
    R([9,000 reads/s]):::app --> A[Replica 1]:::store
    R --> B[Replica 2]:::store
    R --> C[Replica 3]:::store
    W([300 writes/s]):::app --> S[Single writer]:::db
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

Reads fan out across replicas while writes stay on one writer, so each side is sized for its own load.

9,000 reads/s ÷ 3 replicas = **3,000 reads/s each**. The write side stays a **single writer** at 300 writes/s. The lesson runs 3 query replicas and 3 read replicas.

## The trade-offs

- **Two models** and **event plumbing** to build and run.
- **Duplicated data**, since the read side is a copy.
- **Stale reads** for a short time.
- Events can be **delivered twice**, so the projector must be **idempotent**: applying the same event again must not change the result.
- The upside: the read side can be **rebuilt by replaying events**.

## When to use it

```mermaid
flowchart TD
    Q1{"Do reads and writes differ a lot?"}:::warn
    Q1 -->|no| N[One model, plain CRUD]:::good
    Q1 -->|yes| Q2{"Can reads be briefly stale?"}:::warn
    Q2 -->|yes| Y[Use CQRS]:::good
    Q2 -->|no| X[Read from write side]:::bad
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef bad  fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

Load or shape differences justify CQRS; the staleness question decides how the screens read.

Use it when load or shape differs a lot, like **a busy shop or a reporting dashboard**. For simple create, read, update and delete apps, one model is simpler. CQRS **pairs well with event sourcing but does not require it**.

## Pitfalls

> [!WARNING]
> **Make the projector idempotent.** Events can be delivered twice, and a non-idempotent projector would double-count, for example adding an order's total twice.

> [!WARNING]
> **Do not promise instant reads.** The read side lags by about 200 ms, so a screen that queries right after a command can miss the new order.

> [!IMPORTANT]
> **Do not use CQRS for simple CRUD.** Two models and event plumbing cost more than they save when reads and writes look alike.

| Symptom | Fix |
|---|---|
| New order missing right after saving | Return it in the command response, or read from the write side |
| Totals wrong after a redelivered event | Make the projector idempotent |
| Read database is wrong or lost | Rebuild it by replaying events |
| Slow writes under heavy read traffic | Move reads to the read database and add replicas |

## Interview questions

<details>
<summary>A user places an order and the order page, loaded 50 ms later, does not show it. What happened and what do you do?</summary>

The page queried the read database before the projector applied the event. This is eventual consistency, about 200 ms in the lesson. Return the new order in the command response so the screen needs no query, or read from the write side right after the write.
</details>

<details>
<summary>The bus delivers the same OrderPlaced event twice. What breaks, and how do you prevent it?</summary>

A projector that blindly applies each event can duplicate the order or double its total. Make the projection idempotent, for example by writing the whole document keyed by order id, so replays give the same result.
</details>

<details>
<summary>Traffic is 9,000 reads/s and 300 writes/s on one database, and writes are slow. How does CQRS help?</summary>

That is 30 reads per write, and the heavy reads compete with the writes. Moving reads to a denormalized read database removes that load. Run 3 replicas: 9,000 ÷ 3 = 3,000 reads/s each, while the single writer handles 300 writes/s.
</details>

<details>
<summary>The read database is corrupted. Do you lose data?</summary>

No. The write database holds the truth, and the bus stores events durably. Rebuild the read database by replaying events through the projector.
</details>

<details>
<summary>A team wants CQRS for an admin screen doing basic create, read, update and delete. Do you agree?</summary>

No. Reads and writes are alike in load and shape, so two models, an event bus and a projector add cost with no gain. Keep one model, and revisit if loads or shapes diverge.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Commands change state, queries only read | Each side can then have its own model and database |
| Write side normalized, read side denormalized | Rules stay strict while a read is one lookup, no joins |
| Event, bus, projector link the sides | The read database learns about every write |
| Reads are eventually consistent (about 200 ms) | The projector updates after the write commits |
| Projector must be idempotent | Events can be delivered twice |
| Use it only when reads and writes differ a lot | For simple CRUD, one model is cheaper |
