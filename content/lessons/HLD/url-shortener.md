A URL shortener is a giant lookup table from a short code to a long link. The whole design exists to make that one read very fast and never lose a row.

> [!TIP]
> - Two calls: **create** (write, about 40/s) and **redirect** (read, about 4000/s). Redirects must be fast and no link may be lost.
> - A **6-character base 62 code** from an **ID service** (blocks of unique numbers) never collides. **Stateless servers** sit behind a load balancer.
> - A **cache** absorbs about 90 percent of reads, a **sharded database** stores the links, and a **queue** keeps click counting off the fast path.

## URL shortener at a glance

```mermaid
mindmap
  root((URL Shortener))
    API
      Create link
      Redirect
    Numbers
      40 writes per s
      4000 reads per s
      3 TB in 5 years
    Parts
      Load balancer
      ID service
      Cache
    Scale
      Sharding by hash
      Queue for analytics
      Redirect type
```

The branches are the questions to answer in an interview: what the calls are, how big it is, which parts, how it scales.

## The big picture

```mermaid
flowchart TD
    U([User]):::app ==>|"1 request"| LB[Load balancer]:::app
    LB ==>|"2 any server"| S[Stateless servers]:::app
    S -->|"3 get number block"| ID[ID service]:::app
    S ==>|"4 read first"| C[(Cache)]:::store
    S -->|"5 on miss"| DB[(Sharded database)]:::db
    S -.->|"6 click event"| Q[Queue]:::warn
    Q -.-> W[Worker]:::app
    W -.-> A[(Analytics DB)]:::db
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
```

The thick arrows are the hot redirect path; the dashed arrows are async work that never delays a redirect.

A **load balancer** spreads traffic over **stateless servers**. An **ID service** makes unique codes, a **cache** absorbs most reads, a **sharded database** keeps the links, and a **queue** keeps analytics off the fast path.

## How it works

### Create a short link

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant S as Server
    participant I as ID service
    participant D as Database
    U->>S: POST long link
    S->>I: ask for a block of numbers
    I-->>S: block, used once per number
    S->>D: store code and long link
    S-->>U: short link
```

The server only calls the ID service when its block runs out, so most creates never wait on another machine.

1. The request reaches a server through the load balancer.
2. The server takes the **next number from its block** and writes it in base 62. That is the code.
3. It stores the pair (code, long link) in the database.
4. It returns the short link.

### Click a short link

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant S as Server
    participant C as Cache
    participant D as Database
    U->>S: GET short code
    S->>C: look up code
    C-->>S: miss
    S->>D: look up code
    D-->>S: long link
    S->>C: fill cache
    S-->>U: redirect to long link
```

On a hit, steps 3 to 6 disappear: the cache answers and the database is never touched.

## The two calls and the goals

| Call | Type | Input | Output |
|---|---|---|---|
| Create | Write | Long link | Short code (the short link) |
| Redirect | Read | Short code | Redirect to the long link; the browser follows it |

Every click is one redirect, so that is the call that must be fast. Three goals:

- **Fast redirects.**
- **No lost links**, because a lost link is a broken page.
- **Short codes that are hard to guess.**

## The numbers

```text
Writes:    100M links / month  ->  about 40 writes/s
Reads:     40 writes/s x 100 clicks per link  ->  about 4000 redirects/s
Links:     100M x 12 months x 5 years  =  6B links
Storage:   6B links x 500 bytes  =  3 TB
Code size: 62^6  =  about 57B combinations  >  6B links, so 6 characters
```

The system is **read-heavy, about 100 to 1**, so every decision favours the read path.

## Stateless servers

One server cannot take 4000 requests a second. Run several identical servers behind a **load balancer**. They keep **no state**, so any server can answer any request, and you **add servers when traffic grows**.

## The data model

```mermaid
erDiagram
    LINK {
        string code PK
        string long_url
    }
```

Each link is a pair, and we only ever look one up **by its code**. There are no joins and no queries, so a **key-value store or a sharded database** fits well.

## Where the code comes from

The code comes from a **number**. A small **ID service** hands each server a **block of numbers**. Servers never wait on each other and numbers never repeat. The server writes its number in **base 62** (0-9, a-z, A-Z), so codes never collide.

```python
ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"

def to_base62(n: int) -> str:
    if n == 0:
        return ALPHABET[0]
    out = []
    while n:
        n, r = divmod(n, 62)
        out.append(ALPHABET[r])
    return "".join(reversed(out))
```

Any number below $62^6$ becomes a code of at most 6 characters.

## The cache

Every click would land on the database, but most clicks hit a **small set of popular links**. Put a cache in front.

```mermaid
flowchart TD
    R([Redirect request]):::app --> Q{In cache?}
    Q -->|"yes, hit"| H[Answer at once]:::good
    Q -->|"no, miss"| D[(Read database)]:::db
    D --> F[Put answer in cache]:::store
    F --> A[Answer user]:::app
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db    fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
```

A popular code is served from the cache; a rare code misses once, then is cached for next time.

With a 90 percent hit rate: $4000 \times (1 - 0.9) = 400$ database reads per second.

## Click analytics off the fast path

Counting clicks must not slow a redirect. The server **drops a small event on a queue** and moves on. A **worker** reads the queue later and records the click in an **analytics database**. If analytics is slow or down, redirects are unaffected.

## Sharding the database

3 TB will not live on one machine for long. **Hash the code** to choose one of several shards.

```mermaid
flowchart TD
    S[Server]:::app --> H{"hash of code"}
    H --> A[(Shard 1)]:::db
    H --> B[(Shard 2)]:::db
    H --> C[(Shard 3)]:::db
    classDef app fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef db  fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

Codes spread evenly, so each shard gets the **same share of reads and writes**.

## Permanent or temporary redirect

```mermaid
flowchart TD
    Q{Need to count clicks?} -->|"yes"| T[Temporary redirect]:::good
    Q -->|"no, save traffic"| P[Permanent redirect]:::warn
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

| | Permanent | Temporary |
|---|---|---|
| Browser caches it | Yes | No |
| Traffic to us | Lower | Every click |
| Click counting | Hidden | Possible |

Also **expire unused links** and **rate limit creates**.

## Pitfalls

> [!WARNING]
> **Do not let click counting block a redirect.** A synchronous analytics write puts a slow database on the path that must be fast. Send an event to the queue and return.

> [!WARNING]
> **Do not use a permanent redirect if you need click counts.** The browser caches it and later clicks never reach you.

> [!CAUTION]
> **Never lose a stored link.** A lost row is a broken page for every place the short link was shared. Store the pair durably before returning the short link.

| Symptom | Fix |
|---|---|
| Database overloaded by reads | Add or enlarge the cache |
| One machine out of disk | Shard by hash of the code |
| Servers wait on each other for IDs | Give each server a block of numbers |
| Codes easy to guess | Do not expose raw consecutive numbers; mix them before encoding |
| Traffic grows | Add stateless servers |

## Interview questions

<details>
<summary>Traffic doubles to 8000 redirects a second and the database is struggling. What do you do?</summary>

Check the cache hit rate first. At 90 percent the database sees $8000 \times 0.1 = 800$ reads per second, so raising the hit rate or growing the cache cuts the load directly. Add stateless servers for request capacity, and shard by hash of the code if storage or write load is the limit.
</details>

<details>
<summary>Two servers create links at the same moment. How do you guarantee different codes?</summary>

Each server draws numbers from its own block handed out by the ID service, so two servers never hold the same number. The number is written in base 62, so different numbers give different codes. No server waits on another for each create.
</details>

<details>
<summary>The product team wants a click count per link, but redirects must stay fast. How?</summary>

Use a temporary redirect so every click reaches the service. On each redirect the server puts a small event on a queue and returns immediately. A worker reads the queue and writes the click to an analytics database, so a slow analytics store never delays a user.
</details>

<details>
<summary>The 3 TB table no longer fits one machine. How do you split it so no shard is hot?</summary>

Shard by a hash of the code. Hashing spreads codes evenly, so each shard gets about the same share of reads and writes. Lookups are always by code, so the server can compute the shard directly.
</details>

<details>
<summary>How many characters does a code need for 6 billion links, and why?</summary>

Base 62 with 6 characters gives $62^6 \approx 57$ billion combinations, well above 6 billion links. Five characters would give only about 916 million, which is too few.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| About 40 writes/s and 4000 reads/s | Clicks are about 100 per link, so design for reads |
| 6 base 62 characters is enough | $62^6 \approx 57$B combinations versus 6B links |
| Hand out blocks of numbers | Servers never wait on each other and codes never collide |
| Cache in front of the database | 90 percent hits leave only about 400 reads/s for the database |
| Shard by hash of the code | Reads and writes spread evenly over 3 TB |
| Temporary redirect to count clicks | A permanent one is cached by the browser and hides clicks |
