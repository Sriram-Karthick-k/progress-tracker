# 2. LLD session 2: Order book

A 45-minute low-level design drill: a one-line problem, requirements gathered by asking questions, then a design, code and tests in plain Java.

> [!TIP]
> - **The problem:** design the order book of a stock exchange.
> - **How it runs:** the requirements are gathered one question at a time, as with an interviewer. Only what is asked is answered.
> - **Where the code goes:** `playground/lld-practice/order-book/`, plain Java 17, tested with a `Main`.

## The problem

> Design the order book of a stock exchange. Traders submit buy and sell orders for a stock, and the exchange matches them against each other.

That is the whole spec. Everything else is for the candidate to ask.

## The 45 minutes

```mermaid
flowchart LR
    A[Ask for requirements<br/>5 min]:::app --> B[Entities and interfaces<br/>7 min]:::app --> C[Code the core<br/>20 min]:::good --> D[Test<br/>5 min]:::app --> E[Review and one new requirement<br/>8 min]:::warn
    classDef app  fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

The code step gets the most time. If requirements or design run long, the tests are cut down, not the code.

| Step | Minutes | What happens |
|---|---|---|
| Requirements | 5 | Questions are asked, and each answer is written under "Requirements gathered" below |
| Entities and interfaces | 7 | The classes and interfaces are named, with the pattern that fits and the reason |
| Code the core | 20 | The classes are written in `playground/lld-practice/order-book/`, one class at a time |
| Test | 5 | A `Main` that shows the happy path and two edge cases |
| Review | 8 | The design is reviewed, then one new requirement is given to see how much code changes |

## Checklist

- [ ] **1** Requirements asked and written down below
- [ ] **2** Classes and interfaces listed, with the pattern and the reason
- [ ] **3** Core code runs
- [ ] **4** `Main` shows the happy path and two edge cases
- [ ] **5** Review done, and the new requirement tried

## Requirements gathered

- **Matching:** it is not a lookup of whether an order exists. The book holds orders that have not traded yet. A new order is matched against the opposite side: a buy needs a sell, for the same stock, and the buyer must be willing to pay at least what the seller wants. A match is a trade. If there is no counterparty, the order waits in the book.
- **Scope of the system:** it is modelled on a real exchange, and the design is the exchange's side: the order book that receives orders and matches them. Brokers are not part of the design. A trader is whoever submits an order to the exchange. In scope: submitting orders and matching them for a stock. Out of scope: user accounts and login, balances and payments, brokers, market data feeds and screens, and the network between traders and the exchange.

## Design

_Filled in during the session._

## What the new requirement changed

_Filled in during the review._

**Related:** [System design practice: the map](/notebook/system-design/practice/overview) · [LLD session 1: Rate limiter](/notebook/system-design/practice/lld/rate-limiter) · [LLD patterns: the map](/notebook/system-design/pattern/lld/overview)
