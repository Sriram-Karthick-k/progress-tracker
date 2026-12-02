# 3. LLD session 3: Key-value store with expiry

A 45-minute low-level design drill, done with the five steps of the [LLD cheatsheet](/notebook/system-design/practice/lld/cheatsheet): a one-line problem, requirements gathered by asking questions, then a design, code and tests in plain Java.

> [!TIP]
> - **The problem:** design an in-memory key-value store where a value can expire after some time.
> - **How it runs:** the requirements are gathered one question at a time, as with an interviewer. Only what is asked is answered.
> - **Where the code goes:** `playground/lld-practice/key-value-store/`, plain Java 17, tested with a `Main`.

## The problem

> Design an in-memory key-value store. Clients can store a value under a key and read it back later, and a value can be set to expire after some time.

That is the whole spec. Everything else is for the candidate to ask.

## The 45 minutes

```mermaid
flowchart LR
    A[1 Requirements<br/>5 min]:::app --> B[2 Entities and owners<br/>7 min]:::app --> C[3 Code the core<br/>20 min]:::good --> D[4 Test<br/>5 min]:::app --> E[5 Review and stress<br/>8 min]:::warn
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

If requirements or design run long, the tests are cut down, not the code.

## Checklist

- [ ] **1** Verbs found, and rule, input, result and failure asked for each
- [x] **2** Entities and owners listed, with an interface only where a rule can change
- [x] **3** Core code runs
- [x] **4** `Main` shows the happy path, two edge cases and one concurrency check
- [x] **5** Review done, and a new requirement tried

## Requirements gathered

### The candidate's requirements

**Main functionality**

1. I believe its more like a redis kind of thing.
2. Can I assume that key is always a string?
3. Concurrent read and write of a key seems to be main func.
4. User can give a key and we have to store that key with some values, TTL and we have to remove it when it expires.
5. add key, remove key, update existing key can be performed by the user.
6. Since after some time key's are being deleted due to TTL so key store is to be deleted in a TTL, so it has to be in separate thread. I have to confirm whether this is out of scope or not.

**Error handling**

1. Key cannot be deleted twice.
2. cannot update a key which is not there.
3. we can add the key which is already there but it should update TTL and value to be stored.

**Out of scope**

1. auto increment like we have in redis.

### Discussed with the interviewer

- Redis-like means an in-process store only: no network protocol, persistence, replication or other data types.
- Keys are always strings, and values are strings.
- Many threads use the store at the same time, so thread safety is in scope.
- A TTL is optional, and an entry without one never expires. When given, it is a `long` number of milliseconds and must be positive.
- Adding a key that already exists replaces its value and its TTL. Updating writes only if the key exists, and it keeps the existing expiry.
- Updating a missing key is an error, and removing a missing key is an error.
- An expired key counts as missing everywhere: updating or removing it is an error, and adding it works.
- Reading returns the stored value. For a missing or an expired key it returns an empty result, not an error.
- Removing expired entries is in scope. How it is done (a background thread, a check on access, or both) is a design decision to justify, not a requirement.
- There is no memory limit. The store is unbounded, and nothing is configurable.
- Also out of scope: persistence, networking, replication and other data types.

## Design

### Class diagram

```mermaid
classDiagram
    class AutoCloseable {
        <<interface>>
        +close()
    }
    class KeyStoreEngine {
        -store
        -expiryQueue
        -clock
        -wakeup
        -started
        -cleaner
        -closed
        +start()
        +close()
        +add(key, data)
        +add(key, data, ttlMillis)
        +update(key, data)
        +remove(key)
        +get(key) Optional
        ~purgeExpired()
        -cleanerLoop()
    }
    class Key {
        <<record>>
        -value String
        +value() String
    }
    class Value {
        <<immutable>>
        -data String
        -expiresAt long
        +NO_EXPIRY long
        +getData() String
        +getExpiresAt() long
        +isExpired(now) boolean
        +withData(newData) Value
    }
    class ExpiryEntry {
        <<record>>
        -expiresAt long
        -key Key
        +expiresAt() long
        +key() Key
    }
    class KeyNotFoundException {
        <<unchecked>>
    }
    KeyStoreEngine ..|> AutoCloseable
    KeyStoreEngine --> Key : store key
    KeyStoreEngine --> Value : store value
    KeyStoreEngine --> ExpiryEntry : expiryQueue, ordered by expiresAt
    ExpiryEntry --> Key : names the key to expire
    KeyStoreEngine ..> KeyNotFoundException : update and remove throw it
```

The engine holds two structures. The map `store` (key to value) holds the data. The `expiryQueue` is a min-heap of `ExpiryEntry` objects, so the cleaner can ask which key expires next without scanning the map.

| Class | Where it is used |
|---|---|
| `Key` | The key of the map, and the key named inside an `ExpiryEntry` |
| `Value` | The value of the map. It holds the data and `expiresAt`, and answers `isExpired(now)` |
| `ExpiryEntry` | The element of `expiryQueue`. It copies `expiresAt` at the time of the add. When the cleaner pops it, it compares that copy with the `expiresAt` of the `Value` now in the map, and ignores the entry if they differ |
| `KeyNotFoundException` | Thrown by `update` and `remove` when the key is missing or expired |
| `KeyStoreEngine` | Owns the map, the queue, the clock and the cleaner thread. It has no lock around its data: the map is a `ConcurrentHashMap` and the queue is a `PriorityBlockingQueue`. A `wakeup` object is the monitor for `wait` and `notifyAll` |

## What the new requirement changed

The new requirement, given at the review:

> The store holds at most N entries. When it is full and a new key is added, the least recently used entry is dropped. A read counts as a use.

This is a design analysis of how much changes. It was not coded.

| Class | Changes? | Why |
|---|---|---|
| `Key`, `Value`, `ExpiryEntry`, `KeyNotFoundException` | No | None of them knows about capacity |
| `KeyStoreEngine` | Yes | It needs a `maxEntries` argument in the constructor, an eviction step in `add`, and a way to remember the order of use |
| `cleanerLoop` and `purgeExpired` | No | An evicted key leaves a stale `ExpiryEntry` in the queue, and the stale check already ignores an entry whose key is gone or has another expiry |
| `Main` | Add tests | The oldest entry is evicted, a read protects an entry, and the cap holds when many threads add at once |

The hard part is `get`. Until now a read changed nothing, so a `ConcurrentHashMap` was enough and reads ran in parallel. With LRU, a read changes the order of use, so a read is a write.

| Option | How | Trade-off |
|---|---|---|
| `LinkedHashMap` in access order, behind one lock | Every operation takes the lock, and `removeEldestEntry` evicts | Simple and correct for a 45-minute round, but reads no longer run in parallel. A read-write lock does not help, because reads write |
| Keep the `ConcurrentHashMap` and add a second structure for the order | A concurrent list or queue of keys, updated on every read | Many moving parts, and the map and the order structure must stay in step |
| Approximate LRU, or a library such as Caffeine | Sampling or a CLOCK algorithm | Cheap reads, but the eviction is not exactly the least recently used |

Questions to put to the interviewer: Is an expired entry evicted before a live one? Does `update` count as a use? Does a `get` of a missing key count?

One trade-off to state: the stale queue entries of evicted keys stay until their original time, so with long TTLs the queue can hold more entries than the map.

What the session showed:
- The speculative `KeyStoreOptions.size` field of the first diagram was dropped because no requirement asked for it. This new requirement is the first time a size is needed, and it costs one constructor argument, so leaving it out was right.
- A design where a rule has its own interface or its own check (the stale check) absorbed the new requirement with no change in the cleaner.

**Related:** [System design practice: the map](/notebook/system-design/practice/overview) · [LLD cheatsheet](/notebook/system-design/practice/lld/cheatsheet) · [LLD session 1: Rate limiter](/notebook/system-design/practice/lld/rate-limiter)
