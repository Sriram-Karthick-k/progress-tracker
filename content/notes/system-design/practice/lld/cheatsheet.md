# 0. LLD cheatsheet: from the problem statement to working code

Every LLD problem is solved with the same five steps. The verbs of the problem become methods, the nouns become classes, and the real design question is which class owns which verb. This page has the method, one worked example (a parking lot, with code that was run), and the reference tables for the rest.

> [!TIP]
> - **Verbs first.** Turn the problem into verbs, and ask four things about each: what goes in, what the rule is, what comes out, and what can fail.
> - **Trace everything.** Every class and every field must point to a line in the requirements. If it does not, ask about it or drop it.
> - **Interfaces where rules vary, patterns last.** Put an interface only where a rule can change, and name a pattern only when a real force asks for it.
> - **Show it works.** Code the main flow end to end, test it with a `Main`, then add one new requirement and one concurrency test.

## LLD at a glance

```mermaid
mindmap
  root((LLD))
    Understand
      Verbs and rules
      Scope
      Assumptions
    Model
      Entities
      Owners
      Interfaces
    Build
      Main flow
      Edge cases
      Tests
    Harden
      Concurrency
      New requirement
      Patterns
```

## The five steps

```mermaid
flowchart TD
    A[1 Requirements<br/>5 min]:::app --> B[2 Entities and owners<br/>7 min]:::app
    B --> C[3 Code the core<br/>20 min]:::good
    C --> D[4 Test<br/>5 min]:::app
    D --> E[5 Review and stress<br/>8 min]:::warn
    A -.->|"a new rule appears"| A
    C -.->|"a missing rule is found"| A
    E -.->|"a weak spot is found"| B
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

The dashed arrows are normal. Coding often shows a rule that was never asked, and then the requirements list is updated. If time runs short, cut the tests, not the code.

| Step | Minutes | Question it answers | Output |
|---|---|---|---|
| 1. Requirements | 5 | What must the system do, and what is out of scope? | A list of verbs with their rules, a list of what is out, and a list of assumptions |
| 2. Entities and owners | 7 | Which classes exist, and which class owns each verb? | Classes with fields and method signatures, and an interface wherever a rule varies |
| 3. Code the core | 20 | Does the main flow work from start to end? | The main use case first, then the edge cases |
| 4. Test | 5 | Can it be shown to work? | A `Main` with the happy path, two edge cases and one concurrency check |
| 5. Review and stress | 8 | What changes when a requirement is added, or threads arrive together? | A list of the changes needed |

---

# Part 1: The worked example, a parking lot

## Step 1: requirements

The problem as given:

> Design a parking lot.

The requirements come from questions. Each answer turns into a line of the spec:

| Question asked | Answer | What it adds |
|---|---|---|
| What can a driver do? | Park a vehicle and get a ticket, leave with the ticket and pay, and anyone can see how many slots are free | The verbs: `park`, `unpark`, `freeSlots` |
| Which vehicles exist? | Motorcycle, car and truck | A vehicle type |
| Do slots differ? | Small, medium and large. A motorcycle fits any slot, a car fits medium or large, a truck fits large only | A slot size and a fit rule |
| Which slot does a vehicle get? | The nearest one that fits. Slots are numbered from the entrance outwards | An allocation rule |
| How is the fee worked out? | Every started hour counts, at least one hour, at a rate per vehicle type | A fee rule |
| What does `park` return when the lot is full? | No ticket, and no exception | A result for the failure |
| What if a ticket is used twice or is unknown? | It is rejected with an error | A failure rule for `unpark` |
| What is out of scope? | Payment processing, gate hardware, cameras, reservations | A list of exclusions |
| How many gates work at once? | Many, and two cars must never get the same slot | A concurrency requirement |
| What may change later? | New fee rules (weekend, peak hours) and new allocation rules | Two places for an interface |

## Verbs and their rules

| Verb | In | Rule | Out | Fails |
|---|---|---|---|---|
| `park` | A vehicle (plate and type) | Nearest free slot that fits, and the slot is taken for this vehicle | A ticket (id, vehicle, slot, entry time) | The lot is full, so no ticket |
| `unpark` | A ticket id | The ticket is used up and the slot is freed | The fee | The id is unknown or already used |
| `freeSlots` | Nothing | Count the free slots | A number | Nothing |

## Step 2: entities and owners

From the verbs, list the nouns and test each one:

| Noun | Keep? | Why |
|---|---|---|
| Vehicle | Yes | `park` takes it. It carries the plate and the type |
| Slot | Yes | It holds a size and whether it is taken, and `park` changes it |
| Ticket | Yes | `park` creates it and `unpark` consumes it |
| ParkingLot | Yes | It is the entry point of all three verbs |
| Floor, Gate, Driver, Payment | No | No requirement needs them. Floors were not asked about, payment is out of scope, and a driver has no data the rules use |
| ParkingLotFactory | No | A factory is not a thing in the problem |

Then give each verb to the class that already holds the data it needs:

| Verb or rule | Owner | Why it lives there |
|---|---|---|
| "Does this vehicle fit this slot?" | `Slot` | The slot knows its own size |
| "Take this slot, safely" | `Slot` | The slot holds the flag that says whether it is taken |
| "Which slots could this vehicle use, best first?" | `SlotAllocationStrategy` | This rule can change, so it is an interface |
| "What does this stay cost?" | `FeeStrategy` | This rule can change, so it is an interface |
| `park`, `unpark`, `freeSlots` | `ParkingLot` | It holds the slots and the active tickets, and it connects the pieces |

```mermaid
classDiagram
    class ParkingLot {
        -slots
        -active tickets
        +park(vehicle) Optional ticket
        +unpark(ticketId) long fee
        +freeSlots() long
    }
    class Slot {
        -id
        -size
        -taken flag
        +fits(vehicleType) boolean
        +tryTake() boolean
        +release()
    }
    class SlotAllocationStrategy {
        <<interface>>
        +candidates(slots, type) List
    }
    class FeeStrategy {
        <<interface>>
        +fee(type, stay) long
    }
    class NearestFirst
    class HourlyFee
    class SurchargeFee
    class Vehicle {
        <<record>>
        +plate
        +type
    }
    class Ticket {
        <<record>>
        +id
        +vehicle
        +slotId
        +entry
    }
    ParkingLot --> Slot : owns many
    ParkingLot --> SlotAllocationStrategy : uses
    ParkingLot --> FeeStrategy : uses
    ParkingLot ..> Ticket : creates
    Ticket --> Vehicle
    NearestFirst ..|> SlotAllocationStrategy
    HourlyFee ..|> FeeStrategy
    SurchargeFee ..|> FeeStrategy
    SurchargeFee --> FeeStrategy : wraps
```

The two interfaces are the only places where a rule is likely to change. Nothing else got one.

## The flow of `park`

```mermaid
sequenceDiagram
    autonumber
    participant G as Gate
    participant L as ParkingLot
    participant A as Allocation strategy
    participant S as Slot
    G->>L: park(vehicle)
    L->>A: candidates(slots, vehicle type)
    A-->>L: free slots that fit, nearest first
    loop each candidate until one is taken
        L->>S: tryTake()
        S-->>L: true if this gate won, false if another gate was faster
    end
    alt a slot was taken
        L-->>G: ticket
    else none is left
        L-->>G: no ticket
    end
```

The strategy only proposes. The `tryTake()` at the slot decides, so two gates that both see the same slot as free cannot both get it.

## Patterns and the force behind each

| Where | Pattern | Force it answers |
|---|---|---|
| `SlotAllocationStrategy` | Strategy | The allocation rule may change (nearest, closest to the lift) |
| `FeeStrategy`, `HourlyFee` | Strategy | The fee rule may change |
| `SurchargeFee` | Decorator | A weekend surcharge wraps any fee rule without editing it |
| Nothing else | None | No other force appeared, so no more classes were added |

## Concurrency

| Question | Answer |
|---|---|
| What is shared and changed? | The slots (taken or free) and the map of active tickets |
| Which tool? | `AtomicBoolean.compareAndSet` for each slot, so the lock is per slot and not global. A `ConcurrentHashMap` for the tickets |
| What makes `unpark` safe? | `active.remove(id)` is atomic, so a second call with the same ticket finds nothing and is rejected |
| How is it tested? | 200 threads released by a start gate against 10 slots. Exactly 10 tickets must come back, on 10 distinct slots |

## Step 3: the code

Model and slot:

```java
enum VehicleType { MOTORCYCLE, CAR, TRUCK }
enum SlotSize { SMALL, MEDIUM, LARGE }

record Vehicle(String plate, VehicleType type) {}
record Ticket(String id, Vehicle vehicle, int slotId, Instant entry) {}

final class Slot {
    private final int id;
    private final SlotSize size;
    private final AtomicBoolean taken = new AtomicBoolean(false);

    Slot(int id, SlotSize size) { this.id = id; this.size = size; }
    int id() { return id; }

    boolean fits(VehicleType type) {
        return switch (type) {
            case MOTORCYCLE -> true;
            case CAR -> size != SlotSize.SMALL;
            case TRUCK -> size == SlotSize.LARGE;
        };
    }

    boolean isFree() { return !taken.get(); }
    boolean tryTake() { return taken.compareAndSet(false, true); }   // only one caller wins
    void release() { taken.set(false); }
}
```

The two rules that can change:

```java
interface SlotAllocationStrategy {
    List<Slot> candidates(List<Slot> slots, VehicleType type);        // best first
}

final class NearestFirst implements SlotAllocationStrategy {
    public List<Slot> candidates(List<Slot> slots, VehicleType type) {
        return slots.stream().filter(s -> s.fits(type) && s.isFree()).toList();   // slots are listed from the entrance outwards
    }
}

interface FeeStrategy {
    long fee(VehicleType type, Duration stay);
}

final class HourlyFee implements FeeStrategy {
    private final Map<VehicleType, Long> ratePerHour;
    HourlyFee(Map<VehicleType, Long> ratePerHour) { this.ratePerHour = Map.copyOf(ratePerHour); }

    public long fee(VehicleType type, Duration stay) {
        long hours = Math.max(1, (stay.toMinutes() + 59) / 60);       // every started hour counts, at least one
        return hours * ratePerHour.get(type);
    }
}
```

The entry point:

```java
final class ParkingLot {
    private final List<Slot> slots;
    private final SlotAllocationStrategy allocation;
    private final FeeStrategy fees;
    private final Supplier<Instant> clock;                             // injected, so a test can move time
    private final Map<String, Ticket> active = new ConcurrentHashMap<>();
    private final AtomicLong sequence = new AtomicLong();

    ParkingLot(List<Slot> slots, SlotAllocationStrategy allocation, FeeStrategy fees, Supplier<Instant> clock) {
        this.slots = List.copyOf(slots);
        this.allocation = allocation;
        this.fees = fees;
        this.clock = clock;
    }

    Optional<Ticket> park(Vehicle vehicle) {
        for (Slot slot : allocation.candidates(slots, vehicle.type())) {
            if (slot.tryTake()) {                                      // another gate may have won it a moment ago: try the next
                Ticket ticket = new Ticket("T" + sequence.incrementAndGet(), vehicle, slot.id(), clock.get());
                active.put(ticket.id(), ticket);
                return Optional.of(ticket);
            }
        }
        return Optional.empty();                                       // no free slot fits
    }

    long unpark(String ticketId) {
        Ticket ticket = active.remove(ticketId);                       // atomic: a second use finds nothing
        if (ticket == null) {
            throw new IllegalArgumentException("unknown or already used ticket " + ticketId);
        }
        slots.get(ticket.slotId()).release();
        return fees.fee(ticket.vehicle().type(), Duration.between(ticket.entry(), clock.get()));
    }

    long freeSlots() { return slots.stream().filter(Slot::isFree).count(); }
}
```

## Step 4: the test

A `Main` with six slots (small, small, medium, medium, large, large), rates of 10, 20 and 40 per hour, and a clock that the test moves. The output of one run:

```text
1. each vehicle gets the nearest slot that fits
   motorcycle -> slot 0, car -> slot 2, truck -> slot 4
2. a full lot says no
   free slots: 1, another truck: false, another car: false
3. the fee counts every started hour
   car after 2 h 10 min: 60 (expect 60)
   motorcycle after 2 h 10 min: 30 (expect 30)
4. a ticket works once
   second use rejected: unknown or already used ticket T2
5. a freed slot is reused
   next car -> slot 2
6. a new fee rule is one new class
   weekend fee, car, 2 h 10 min: 90 (expect 90)
7. 200 gates at once, 10 slots
   round 1: tickets = 10, distinct slots = 10, free = 0
   round 2: tickets = 10, distinct slots = 10, free = 0
   round 3: tickets = 10, distinct slots = 10, free = 0
```

In case 2, one small slot stays free, and neither another truck nor another car fits it. Case 7 is the concurrency check: 200 threads, 10 slots, exactly 10 tickets on 10 different slots in all three rounds.

## Step 5: the new requirement

"On weekends every fee is 1.5 times higher."

```java
final class SurchargeFee implements FeeStrategy {
    private final FeeStrategy inner;
    private final double factor;
    SurchargeFee(FeeStrategy inner, double factor) { this.inner = inner; this.factor = factor; }

    public long fee(VehicleType type, Duration stay) {
        return Math.round(inner.fee(type, stay) * factor);
    }
}
```

| What changed | What did not |
|---|---|
| One new class, `SurchargeFee`, and one line where the lot is created | `ParkingLot`, `Slot`, `HourlyFee`, `NearestFirst` |

That is the proof of the design: a new rule meant a new class and no edit to existing logic.

---

# Part 2: The reference tables

## Requirement questions, by area

| Area | Ask |
|---|---|
| Actors | Who uses it, and is there more than one kind of user? |
| Verbs | What can each actor do? |
| Inputs | What is in each request, and what is invalid? |
| Rules | When several choices exist, which wins? What are the limits and the prices? |
| Results | What does each verb return, and what events does it cause? |
| Failures | What happens on a missing item, a duplicate, a full system or a bad state? |
| Scope | What is out? Money, accounts, screens and networks usually are |
| Time | Is there expiry, a timeout or a schedule, and which clock is used? |
| Scale | How many callers at once, and is the data shared? |
| Storage | Is it in memory in one process? |
| Future | What is likely to be added, so an interface is placed there? |

Write every answer down, and keep a separate list of assumptions to confirm.

## Entity and owner tests

| Test | Question | Result |
|---|---|---|
| Entity | Does a verb act on this noun, or does a rule need its data? | Keep if yes, drop if no |
| Field | Which requirement line needs it? | Keep if there is one, ask or drop if not |
| Owner | Which class already holds the data this verb needs? | The verb goes there |
| Interface | Can this rule change, or have several versions? | Put an interface there |
| Factory, manager, helper | Is it a thing in the problem, or only a way to build or wire things? | It is not an entity |
| Value or identity | Is it compared by its fields, or by who it is? | Records for values, classes for things with identity |

## SOLID with the smell for each

| Principle | The smell | The fix |
|---|---|---|
| S: one reason to change | One class parses, prices and prints | Split by reason to change |
| O: add code, do not edit | A `switch` on type that grows with every feature | An interface and one class per case |
| L: a subtype works wherever the base works | A subclass that throws "not supported" | Rethink the hierarchy, or use composition |
| I: small interfaces | Implementers with empty methods | Split the interface |
| D: depend on abstractions | `new ConcreteThing()` inside the logic | Inject it through the constructor |

## Which pattern

```mermaid
flowchart TD
    A{Does a rule or algorithm<br/>have several versions?}:::q -->|yes| S1[Strategy]:::good
    A -->|no| B{Does behaviour depend on a<br/>status that changes over time?}:::q
    B -->|yes| S2[State]:::good
    B -->|no| C{Must several parties react<br/>to one event?}:::q
    C -->|yes| S3[Observer]:::good
    C -->|no| D{Extra behaviour around<br/>an existing object?}:::q
    D -->|yes| S4[Decorator]:::good
    D -->|no| E{Pick the class to build<br/>from a type or a name?}:::q
    E -->|yes| S5[Factory]:::good
    E -->|no| F{An action to undo,<br/>queue or replay?}:::q
    F -->|yes| S6[Command]:::good
    F -->|no| G[No pattern, keep it plain]:::warn
    classDef q    fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

| Pattern | The smell | Typical use |
|---|---|---|
| [Strategy](/notebook/system-design/pattern/lld/strategy) | An `if/else` chain choosing an algorithm | Fees, discounts, allocation, routing, rate limiting |
| [State](/notebook/system-design/pattern/lld/state) | `switch` on a status in many methods | Vending machine, ATM, order status, elevator |
| [Observer](/notebook/system-design/pattern/lld/observer) | One event, many reactions | Notifications, price alerts, pub-sub |
| [Factory Method](/notebook/system-design/pattern/lld/factory-method) | Callers must not know the concrete class | Vehicles, notification channels, payment clients |
| [Builder](/notebook/system-design/pattern/lld/builder) | A constructor with many optional arguments | Requests, configurations |
| [Decorator](/notebook/system-design/pattern/lld/decorator) | Add behaviour without changing the class | Surcharges, retry or logging around a call |
| [Singleton](/notebook/system-design/pattern/lld/singleton) | Exactly one instance | Config, logger. Prefer injection |
| Command | An action must be undone, queued or replayed | Text editor undo, job queues |
| Chain of Responsibility | A request passes through handlers until one deals with it | Log levels, ATM note dispensing, approvals |
| Composite | A tree whose parts are used like one | File system, menus |
| Adapter | An interface must fit another one | Different payment gateways behind one interface |
| Facade | A simple front for a messy subsystem | A booking service in front of several steps |
| Proxy | Control access to an object | Caching, access checks, lazy loading |
| Template Method | The same skeleton with a few steps that vary | Game turn loop, report generation |

## Data structure for the job

| Need | Structure |
|---|---|
| Lookup by key | `HashMap` |
| Always the smallest or largest first | `PriorityQueue` |
| Sorted by key, with range or nearest queries | `TreeMap` |
| First in, first out | `ArrayDeque` |
| Sliding window | `ArrayDeque` |
| Remove the oldest in O(1) with lookup | `HashMap` and a doubly linked list (LRU), or `LinkedHashMap` |
| Uniqueness | `HashSet` |
| Counting a small known range | An `int[]` |
| Graph | A map from node to its neighbours |

## Concurrency, by situation

The full table is in the [concurrency handbook](/notebook/concurrency/overview).

| Situation | Tool |
|---|---|
| One counter updated by many threads | `AtomicInteger`, or `synchronized` |
| Take a resource, only one may win | `AtomicBoolean.compareAndSet` |
| Several fields that must change together | One lock around them, per key and never global |
| Check, then act, on a map | `merge`, `compute` or `putIfAbsent`, not `get` then `put` |
| Many readers, rare writers | `ReentrantReadWriteLock` |
| A read that changes state (an LRU `get`) | The write lock, or an ordinary lock |
| Hand work from one thread to another | `BlockingQueue` |
| Limit how many use a resource | `Semaphore` |
| A periodic job | `ScheduledExecutorService` |

## Classic problems and their key idea

| Problem | Core entities | Key idea | The trap |
|---|---|---|---|
| Parking lot | Slot, Vehicle, Ticket | Strategy for allocation and fee | Two gates taking one slot |
| Elevator | Elevator, Request, Controller | State (idle, moving, doors), Strategy for scheduling | Requests that arrive while moving |
| Vending machine | Machine, Product, Coin | State | Refunds and out-of-stock cases |
| LRU cache | Cache, Node | `HashMap` and a doubly linked list, O(1) | `get` changes the order, so it is a write |
| Tic-tac-toe, chess, snake and ladder | Board, Player, Move | Validation in one place, Strategy for piece moves, Command for undo | Checking the win in O(1) with row and column counters |
| Splitwise | User, Expense, Split | Strategy (equal, exact, percent) | Rounding of money |
| Seat booking | Show, Seat, Booking | State (held, confirmed, expired) | A hold with expiry, and one winner per seat |
| ATM | ATM, Card, Account | State, and Chain of Responsibility for the notes | The debit must be atomic |
| Library | Book, Copy, Member, Loan | Strategy for fines | A book is not a copy |
| Logger | Logger, Level, Appender | Chain of Responsibility, Observer | Writes from many threads, through a queue |
| Notification service | Notification, Channel, Template | Strategy, Factory, Decorator for retries | A retry must not send twice |
| File system | Node, File, Directory | Composite | Path resolution and recursive size |
| Text editor with undo | Document, Command | Command with undo and redo stacks | A new edit clears the redo stack |
| Pub-sub | Topic, Subscriber, Message | Observer, one queue per subscriber | A slow subscriber must not block the others |
| [Rate limiter](/notebook/system-design/practice/lld/rate-limiter) | Request, Rule | Strategy and Factory | The clock is read inside the lock |

## What to say at each step

| Step | Say |
|---|---|
| 1 | "The verbs I see are A, B and C. For A, what goes in, what is the rule, what comes out, and what can fail? What is out of scope?" |
| 2 | "These are the nouns. I keep X because verb A needs it. I drop Y because no requirement uses it. Verb A lives on X because it holds the data." |
| 2 | "This rule can change, so it is an interface. Nothing else gets one." |
| 3 | "I will code the main flow end to end first, then the edge cases." |
| 4 | "Here is the happy path, two edge cases and a concurrency check." |
| 5 | "If a new rule arrives, this one class changes and nothing else. For concurrent callers the shared state is X, protected by Y." |

## Mistakes to avoid

| Mistake | Fix |
|---|---|
| Starting to code before the verbs and rules are clear | Spend the first five minutes on questions |
| Fields and classes taken from a real app, not from the requirements | Trace every field to a requirement line, or ask |
| A factory or a manager listed as an entity | Entities are things in the problem |
| One class that does everything | Give each verb to the class that holds its data |
| An interface for everything | An interface only where a rule can vary |
| A pattern named before a force appears | Write the `if/else` problem first, then the pattern that removes it |
| Public mutable fields, no validation | Immutable records for values, validate in the constructor |
| Reading the clock before taking the lock | Read the time inside the critical section |
| Check, then act, as two calls on shared state | One atomic operation, or one lock around both |
| No test, or only the happy path | Happy path, two edge cases, one concurrency check, one new requirement |

## Test checklist

- [ ] The happy path of every verb
- [ ] A full, empty or missing case for every failure rule
- [ ] A repeated call, such as a second `unpark` with the same ticket
- [ ] Many threads at once on the same item, with an exact expected count
- [ ] Time moved by a fake clock, not by sleeping
- [ ] One new requirement, and a count of how many existing classes changed

## Session note template

```markdown
# N. LLD session N: <Problem>
## The problem            one or two sentences, exactly as given
## Requirements gathered  verbs with rules, scope, assumptions
## Design                 entities, owners, interfaces, class diagram, patterns with the force each answers
## Concurrency            what is shared, which tool, how it is tested
## What the new requirement changed
```

**Related:** [System design practice: the map](/notebook/system-design/practice/overview) · [LLD patterns: the map](/notebook/system-design/pattern/lld/overview) · [Concurrency handbook](/notebook/concurrency/overview) · [LLD session 1: Rate limiter](/notebook/system-design/practice/lld/rate-limiter)
