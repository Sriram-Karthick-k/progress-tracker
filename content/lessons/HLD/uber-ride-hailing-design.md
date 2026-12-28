A ride-hailing backend is mostly a location-tracking system with a trip system on the side, because the heavy load is where the drivers are, not where the riders go.

> [!TIP]
> - The hard load is **500,000 driver location updates per second**, not about 230 trips per second, so locations live in **Redis**, not a SQL table.
> - A **grid of cells** (geohash or H3) turns "nearest drivers" into a lookup of **9 cells**. The matcher ranks them by **road ETA** and **locks** one driver atomically.
> - A trip is a **state machine** with one conditional write per change. Payment runs from a **Kafka** event with an **idempotency key**, so retries never double charge.

## Designing Uber at a glance

```mermaid
mindmap
  root((Uber design))
    Load
      Location writes
      Trips are small
      Fifty MB per second
    Finding drivers
      Grid cells
      Redis by cell
      Nine cell lookup
    Trip
      Match and lock
      State machine
      Surge and fare
    Safety
      Idempotent payment
      Durable trip state
      Self healing Redis
```

The four branches answer four questions: how big the load is, how to find drivers, how a trip runs, and what happens when parts fail.

## The big picture

```mermaid
flowchart TD
    R([Rider app]):::app ==>|"1 HTTPS"| G[API gateway]:::app
    G -->|"2 request"| T[Trip service]:::app
    T -->|"3 write requested"| DB[(Trip DB)]:::db
    T ==>|"4 match"| M[Matcher]:::app
    M -->|"5 nearby drivers"| RD[(Redis cells)]:::store
    M -->|"6 road time"| E[ETA service]:::app
    T -.->|"7 trip done"| K[(Kafka)]:::store
    K -.->|"8 event"| P[Payment service]:::app
    P -->|"9 record"| L[(Ledger)]:::db
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

The ride enters at the edge (gateway), becomes a trip, is matched in the core (Redis for drivers, the ETA service for road times), and ends on the money side (Kafka, payment, ledger). The dashed edges are asynchronous.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant R as Rider
    participant T as Trip service
    participant M as Matcher
    participant D as Driver
    R->>T: Request ride over HTTPS
    T->>T: Write trip as requested
    T->>M: Find a driver
    M->>M: Read 9 cells, rank by ETA, lock best
    M->>D: Offer trip, 15 s to accept
    D-->>M: Accept
    M-->>T: Matched
    T-->>R: Driver on the way
```

1. The call goes through the API gateway, which balances load and checks the token.
2. The trip service writes the trip as `requested`, then hands it to matching.
3. The matcher reads drivers from the rider's cell and its 8 neighbours and ranks them by road ETA.
4. It locks the best driver and offers the trip. If there is no answer in 15 seconds, the next driver gets it.

## The real load is location

| Quantity | Arithmetic | Result |
|---|---|---|
| Location writes | 2,000,000 drivers ÷ 4 s | **500,000 writes/s** |
| Location bandwidth | 500,000 × 100 bytes | **50 MB/s** |
| Trips | 20,000,000 ÷ 86,400 s | about **230/s**, about 700 at peak |

Requirements: request a ride, see nearby cars, pay. The system must match fast, stay up when a region is busy, and **never give one driver two trips**. Trips are tiny next to location traffic, so the design is driven by location.

## Why not just query the database

The obvious query sorts all 2,000,000 drivers by distance to the rider. That scans every row for every request, while the same table is rewritten 500,000 times a second. It is too slow to read and too hot to write.

## Grid cells: nine lookups, not two million rows

Cut the map into cells with **geohash** or **H3**. A driver belongs to exactly one cell, so the rider searches only their own cell and its 8 neighbours.

```mermaid
flowchart TD
    A([Rider location]):::app -->|"1 map to cell"| B[Own cell]:::good
    B -->|"2 add neighbours"| C[9 cells total]:::good
    C -->|"3 read drivers"| D[(Redis)]:::store
    X[Scan 2,000,000 rows]:::bad -.->|"avoided"| D
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef bad   fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

The search cost no longer depends on how many drivers exist in the world, only on how many are in 9 cells.

## Location service and Redis

```mermaid
flowchart TD
    D([Driver app]):::app ==>|"1 every 4 s"| L[Location service]:::app
    L -->|"2 latest point only"| R[(Redis by cell)]:::store
    L -.->|"3 every point"| K[(Kafka history)]:::store
    R -->|"4 short expiry"| O[Offline drivers vanish]:::warn
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
```

Redis keeps only the **latest point per driver**, **sharded by cell**, with a short expiry so a driver who goes offline disappears by themselves. Kafka keeps every point for history and analytics.

## Matching: rank, lock, offer

```mermaid
flowchart TD
    A[Read 9 cells]:::app --> B[Rank by road ETA]:::app
    B --> C{"Lock best driver?"}
    C -->|"yes"| D[Offer for 15 s]:::good
    C -->|"no, taken"| B
    D --> E{"Accepted?"}
    E -->|"yes"| F[Trip matched]:::good
    E -->|"timeout"| G[Try next driver]:::warn
    G --> B
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

The lock is an **atomic Redis call**, so two concurrent requests cannot both take the same driver.

> [!IMPORTANT]
> **Rank by road time, not straight-line distance.** Rivers and one-way streets make the nearest point on the map the wrong car. The matcher asks the routing (ETA) service.

Worked example: driver B has 1.6 km to drive at 24 km/h, so $1.6 / 24 = 0.0667$ h = **4 minutes**, and B wins.

## Trip state machine

```mermaid
stateDiagram-v2
    [*] --> Requested
    Requested --> Matched
    Matched --> Arrived
    Arrived --> InTrip
    InTrip --> Done
    Done --> [*]
    Requested --> Cancelled
    Matched --> Cancelled
    Arrived --> Cancelled
```

Each change is **one conditional write**, for example "set `matched` only if the state is `requested`". A trip can never jump backwards, and a rider can cancel only before the ride starts. The state lives in the database, which is what makes recovery possible.

## Surge pricing and fare

Surge balances the market **cell by cell**: demand over supply. With 90 riders and 60 free drivers, $90 / 60 = 1.5$. The higher price pulls drivers in and thins out requests.

| Part | Amount |
|---|---|
| Base fee | $2 |
| Distance | $8 |
| Time | $6 |
| Subtotal | 2 + 8 + 6 = **$16** |
| Surge locked at booking | 16 × 1.5 = **$24** |

The surge is locked at booking, so the rider pays the price they were shown even if surge changes mid-trip.

## Payment

When the trip completes, an event goes through **Kafka** to the payment service. It charges the card with an **idempotency key** and records the result in a **ledger**. A retry with the same key returns the first result instead of billing twice.

## Failures and cheap recoveries

```mermaid
flowchart TD
    F1[Dispatch server dies]:::bad --> R1[Trip state in DB]:::good
    R1 --> O1[Another server resumes]:::good
    F2[Driver ignores offer]:::bad --> R2[15 s timeout]:::good
    R2 --> O2[Next driver gets it]:::good
    F3[Redis loses a shard]:::bad --> R3[Drivers re-send location]:::good
    R3 --> O3[Refilled within 4 s]:::good
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef bad  fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

Each failure has a recovery that costs nothing extra: durable trip state, timeouts, and a location stream that rebuilds itself.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Fresher locations | Better matches | More writes, so 4 s is a compromise |
| Locking a driver | No double trips | One extra call |
| Bigger cells | Fewer lookups | More drivers to rank |
| Smaller cells | Fewer drivers to rank | More cells to read |

## Pitfalls

> [!CAUTION]
> **Never keep live driver locations in a SQL table.** 500,000 writes per second rewrite every row constantly, and the nearest-driver query scans them all.

> [!WARNING]
> **Charge with an idempotency key.** Retries are normal in a queue-driven flow, and without the key a retry bills the card twice.

> [!WARNING]
> **Lock the driver before you offer the trip.** Without the atomic lock, two nearby riders can be matched to the same car.

| Symptom | Fix |
|---|---|
| A driver gets two trips | Atomic lock in Redis before the offer |
| Rider matched to a car across a river | Rank by road ETA, not straight line |
| Offline drivers still appear | Short expiry on the latest point |
| Card billed twice | Idempotency key on the charge |
| Trip lost when a server dies | Trip state in a durable database |

## Interview questions

<details>
<summary>A teammate proposes a SQL table of drivers sorted by distance for each ride request. At 2 million drivers, what breaks?</summary>

Every request scans all 2,000,000 rows, and the table is rewritten 500,000 times a second by location updates. Reads and writes fight over the same hot rows. Keep only the latest point per driver in Redis, sharded by grid cell (geohash or H3), and read the rider's cell plus its 8 neighbours.
</details>

<details>
<summary>Two riders request at the same moment and both see driver D as best. What stops a double booking?</summary>

The matcher locks the driver with an atomic Redis call, and only one request wins it. The loser gets "taken", goes back to its ranked list and tries the next driver. The lock costs one extra call but guarantees one driver never gets two trips.
</details>

<details>
<summary>A dispatch server crashes in the middle of matching 1,000 trips. What happens to them?</summary>

Each trip was written as `requested` or `matched` in the database before matching started. Another dispatch server reads that durable state and resumes. Conditional writes keep the states from jumping backwards during the resume.
</details>

<details>
<summary>The payment service retries after a timeout and the rider sees two $24 charges. What went wrong?</summary>

The charge had no idempotency key, so the retry was treated as a new payment. The trip-completed event should carry a key, and the payment service should return the stored result for a key it has seen. The ledger then records one charge per trip.
</details>

<details>
<summary>A Redis shard is lost during peak. How long are drivers missing, and why?</summary>

About 4 seconds, because every driver app re-sends its position every 4 seconds and the location service rewrites the latest point into the new shard. Entries also expire on their own, so stale data never lingers. No manual rebuild is needed.
</details>

<details>
<summary>90 riders and 60 free drivers in one cell: what is surge, and what does a $16 fare become?</summary>

Surge is demand over supply for that cell: $90 / 60 = 1.5$. The fare is $2 + $8 + $6 = $16, and with surge locked at booking it becomes $16 × 1.5 = $24. The higher price attracts drivers and reduces requests, which pushes the ratio back toward 1.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Location is the load: 500,000 writes/s, 50 MB/s | Trips are only about 230/s, so the design follows location |
| Use cells and look up 9 | It replaces a scan of 2,000,000 rows |
| Rank by road ETA, then lock atomically | Straight lines lie, and the lock prevents double trips |
| Trip = state machine with conditional writes | States never go backwards and a dead server can be resumed |
| Idempotency key on every charge | Kafka retries must never bill twice |
| Every failure has a cheap recovery | Durable state, timeouts and 4 s location refresh |
