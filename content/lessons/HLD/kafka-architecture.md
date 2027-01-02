Kafka is one append-only log per partition, and every feature (ordering, scaling, replay, failover) follows from that single idea.

> [!TIP]
> - **Kafka is a distributed commit log**: producers only append, and every record gets an **offset** inside its **partition**. Order holds only within one partition, and the **key** picks the partition.
> - **Brokers** store partitions, each with a **leader** and **followers**. If a broker dies, the **controller** promotes an **in sync** follower. **Consumer groups** split the partitions, and each group keeps its own **committed offset**.
> - **Retention** (7 days by default) means reading deletes nothing, so new consumers can replay. **When you commit** decides at most once, at least once or exactly once, and **skewed keys** create hot partitions.

## Kafka at a glance

```mermaid
mindmap
  root((Kafka))
    Storage
      Commit log
      Partitions
      Retention
    Cluster
      Brokers
      Leader and followers
      Controller
    Clients
      Producer key
      Consumer groups
      Committed offset
    Trade-offs
      Delivery semantics
      Hot partitions
      Disk friendly speed
```

The four branches are the four questions to answer: where data lives, who runs it, who uses it, and what goes wrong.

## The big picture

```mermaid
flowchart TD
    P([Producers]):::app ==>|"1 append by key"| L[("Partition leaders")]:::db
    L -->|"2 replicate"| F[("Followers")]:::store
    L -->|"3 pull at own pace"| G([Consumer groups]):::app
    CT[Controller]:::warn -.->|"manages leaders"| L
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
```

Producers and consumers never talk to each other; both talk only to the leaders, and the controller decides who the leaders are.

Producers **append records by key**, brokers **store replicated partitions**, a controller **manages leaders**, and consumer groups **pull** data when they are ready. Because consumers pull, a slow consumer never slows a producer.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant P as Producer
    participant L as Leader broker
    participant F as Follower
    participant C as Consumer
    P->>L: send record with key
    L->>F: replicate record
    F-->>L: copy done
    L-->>P: ack with acks all
    C->>L: poll from committed offset
    L-->>C: batch of records
    C->>L: commit new offset
```

The producer hears success only after the in sync replicas hold the record, and the consumer's position is a separate commit it makes itself.

1. The producer hashes the key and sends the record to the leader of that partition.
2. The leader appends it at the next offset, and the followers copy it.
3. With `acks=all` the producer gets its ack after the in sync replicas have the record.
4. The consumer polls from its group's committed offset and gets a batch.
5. It processes the batch and commits the new offset.

## Why put a log in the middle

Without a middle layer, 3 services feeding 3 others need $3 \times 3 = 9$ custom connections, and every new service adds more. With Kafka in the middle each service connects once: $3 + 3 = 6$ connections. A new service plugs in without touching the others.

| | Point to point | Through Kafka |
|---|---|---|
| Connections for 3 and 3 | 9 | 6 |
| Adding a service | New link to every peer | One link to Kafka |
| Coupling | Tight | Loose |

## The commit log and offsets

Kafka is built on one simple idea, a **commit log**. Producers only **append to the end**, and every record gets a number called an **offset**. Nothing is edited in place, and that is why the log is simple, fast and replayable.

## Topics and partitions

A **topic** is split into **partitions**, and each partition is its own log with its own offsets. Records are **ordered inside one partition, not across them**. If you need order for one thing (a user, an order), all its records must land in the same partition.

## Brokers spread the load

Partitions live on servers called **brokers**. Spreading the partition leaders over three brokers spreads the load, so no single machine carries the whole topic.

## The key picks the partition

```mermaid
flowchart TD
    R["Record with key user 42"]:::app -->|"hash of key"| H{Which partition?}
    H -->|"same key, same answer"| P1[("Partition 1")]:::db
    H -.->|"other keys"| P0[("Partition 0")]:::db
    H -.->|"other keys"| P2[("Partition 2")]:::db
    classDef app fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef db  fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

The hash is deterministic, so every record for user 42 goes to partition 1 and stays in order.

## Consumer groups

Consumers in the same **group** split the partitions between them, and **each partition goes to exactly one consumer** of the group.

```mermaid
flowchart TD
    T0[("Partition 0")]:::db ==> C1([Consumer 1]):::app
    T1[("Partition 1")]:::db ==> C2([Consumer 2]):::app
    T2[("Partition 2")]:::db ==> C3([Consumer 3]):::app
    classDef app fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef db  fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

With 3 partitions, a fourth consumer in the group would sit idle, so **the number of partitions caps the parallelism**.

## Committed offsets and lag

Each group remembers its own position, the **committed offset**. The same records are read twice without either group noticing.

| Group | Committed offset | Meaning |
|---|---|---|
| Billing | 5 | Has processed up to 5 |
| Analytics | 2 | Is further behind |

The gap between a group's committed offset and the end of the log is the **lag**. Growing lag means the group cannot keep up.

## Replication

Each partition is copied to other brokers. **Writes go to the leader**, and the **followers copy from it**. The followers that are caught up form the **in sync replicas**. With `acks=all` the producer hears success only after the in sync replicas have the record.

```properties
# producer settings for durability
acks=all
enable.idempotence=true
```

## Failover

```mermaid
flowchart TD
    A[Leader broker dies]:::bad --> B[Controller notices]:::app
    B --> C[Picks in sync follower]:::good
    C --> D[New leader serves]:::good
    D --> E[Clients switch over]:::good
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef bad  fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

The new leader was in sync, so it already holds every acknowledged record and nothing is lost.

## Retention and replay

Kafka **does not delete a record when it is read**. Records stay for a **retention period, 7 days by default**, and then old segments are dropped. A new consumer can start from the beginning and **replay history**, and a buggy consumer can be fixed and re-run.

## Why Kafka is fast

Kafka works **with the disk, not against it**.

| Technique | Effect |
|---|---|
| Sequential appends | Disk writes stay fast |
| OS page cache | Hot data is served from memory |
| Zero copy | Bytes go straight from disk to the network |
| Batching | Many records per request |

## Delivery semantics: when you commit

```mermaid
flowchart TD
    Q1{Can you lose records?} -->|yes| A["Commit first, at most once"]:::warn
    Q1 -->|no| Q2{Can you handle duplicates?}
    Q2 -->|yes| B["Process first, at least once"]:::good
    Q2 -->|no| C["Transactions, exactly once"]:::good
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
```

How often a record is processed depends on **when you commit the offset**. Commit first and a crash loses records. Process first and a crash repeats them. **Transactions and idempotent producers** give exactly once inside Kafka.

## Hot partitions

Partitions only help if the load is even. If one key sends **60 percent** of the traffic, its partition and its broker become the bottleneck while the others idle. Adding partitions does not help, because the hash still sends that key to one place.

## Pitfalls

> [!WARNING]
> **Do not expect order across partitions.** Order holds only inside one partition, so records that must stay in order need the same key.

> [!WARNING]
> **Do not add consumers beyond the partition count.** Each partition goes to one consumer in a group, so extra consumers sit idle.

> [!CAUTION]
> **Do not commit the offset before processing if loss matters.** A crash after the commit skips the records that were never processed.

> [!WARNING]
> **Do not pick a skewed key.** One key with 60 percent of the traffic turns one partition and one broker into the bottleneck.

| Symptom | Likely cause → fix |
|---|---|
| Records lost after a consumer crash | Commit before processing → process first, then commit |
| Duplicates after a crash | Process first, commit later → make processing idempotent or use transactions |
| One broker at full load, others idle | Skewed key → choose a more even key |
| A new consumer stays idle | More consumers than partitions → add partitions |

## Interview questions

<details>
<summary>A group has 4 consumers on a topic with 3 partitions, and one consumer does nothing. Why, and what do you do?</summary>

Each partition is assigned to exactly one consumer in a group, so 3 partitions keep only 3 consumers busy. The fourth has nothing to read. Partitions cap the parallelism, so add partitions if you need more consumers, or remove the idle one.
</details>

<details>
<summary>Events for one user arrive out of order at the consumer. What do you check?</summary>

Order holds only inside one partition. Check that the producer sets the user id as the key, so the hash sends all of that user's records to the same partition. Without a key, the records can spread over several partitions and lose their order.
</details>

<details>
<summary>The leader broker of a partition crashes right after the producer got an ack. Is the record lost?</summary>

Not with `acks=all`. The ack came only after the in sync replicas had the record, so the follower the controller promotes already holds it. Clients switch to the new leader and nothing acknowledged is lost.
</details>

<details>
<summary>A consumer crashes after it committed offset 100 but before it processed records 90 to 100. What happens?</summary>

Those records are never processed, because the group restarts from the committed offset. That is at most once. Commit after processing instead, which gives at least once, and make the processing idempotent to absorb the repeats.
</details>

<details>
<summary>One key carries 60 percent of the traffic and one broker is overloaded. What is wrong and how do you fix it?</summary>

The hash always sends that key to the same partition, so its leader broker takes most of the load while the others idle. More partitions will not help. Pick a more even key, or spread the hot key over several partitions if its ordering allows.
</details>

<details>
<summary>A new service joins next week and needs the last 3 days of events. Can Kafka give them?</summary>

Yes. Reading never deletes a record, and the default retention is 7 days. The new consumer group starts from an older offset and replays the history, and the other groups are not affected.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Order holds only inside one partition | Each partition is its own log, and the key picks it |
| Partitions cap consumer parallelism | Each partition goes to one consumer in a group |
| Use `acks=all` for durability | The ack comes after the in sync replicas have the record |
| Each group has its own committed offset | Groups read the same records at their own pace, and the gap is the lag |
| Commit time sets the delivery guarantee | Commit first loses, process first repeats, transactions give exactly once |
| Watch for skewed keys | One hot key makes one partition and one broker the bottleneck |
