# 5. Data Modeling Cheat Sheet — Entities, Keys, Relationships, Classes & Good Practices

A data model answers two questions: **what is each thing** (an entity or a class) and **which facts live inside it**. A good model keeps every fact with its owner, refers to other things by id, and lets the database or the type system refuse invalid states.

> [!TIP]
> **TL;DR: the 30-second interview answer**
> - Start from **requirements and access patterns**: nouns become entities, verbs become relationships, endpoints become queries and indexes.
> - Inside an entity or class keep **its own facts, an id, foreign-key ids, a status enum, timestamps, a version and the rules that guard them**. Leave out **derived values, copies of other entities, other aggregates' lists and presentation fields**.
> - Default to a **normalized relational schema** with constraints. Denormalize only for a measured read path, and keep the normalized tables as the source of truth.

## Data modeling at a glance

```mermaid
mindmap
  root((Data modeling))
    Process
      Requirements
      Entities and keys
      Access patterns
      Normalize first
      Scale and shard
    Inside an entity
      Own facts
      Surrogate id
      FK ids
      Status enum
      Timestamps and version
    Outside an entity
      Derived values
      Copies of other data
      Other aggregates
      DTO fields
    Guardrails
      NOT NULL
      UNIQUE
      CHECK
      FOREIGN KEY
```

## The process: six steps

```mermaid
flowchart LR
    A["1 · Requirements<br/>and endpoints"]:::app --> B["2 · Entities,<br/>keys, relations"]:::app
    B --> C["3 · Columns<br/>and constraints"]:::app
    C --> D["4 · Indexes for<br/>access patterns"]:::store
    D --> E["5 · Denormalize?<br/>only if measured"]:::warn
    E --> F["6 · Shard?<br/>by main access path"]:::warn
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
```

The order matters: steps 1 to 4 decide correctness, steps 5 and 6 are performance work and come only after something is measured.

| Step | Question | Output |
|---|---|---|
| 1 Requirements | What must users do, and which queries does that cause? | list of endpoints with their reads and writes |
| 2 Entities | What are the nouns, and what identifies each one? | tables or classes with ids, plus relationships |
| 3 Columns | Which facts describe each entity, and what must never be invalid? | types, `NOT NULL`, `UNIQUE`, `CHECK`, foreign keys |
| 4 Indexes | Which filters and sort orders do the queries use? | indexes that match them |
| 5 Denormalize | Is a read path measurably too slow after indexing? | a copy or summary, plus a drift check |
| 6 Shard | Does one node no longer hold the data or the traffic? | a shard key chosen from the main access path |

## From requirement to model

| Requirement sentence | Modeling decision |
|---|---|
| "A customer places orders" | entities `Customer` and `Order`; one-to-many; `orders.customer_id` |
| "An order has several products, each with a quantity" | many-to-many through `order_items(order_id, product_id, qty)` |
| "Show the latest 10 orders of a customer" | index `(customer_id, created_at)` |
| "An order moves from created to paid to shipped" | `status` enum with legal transitions inside `Order` |
| "Invoices must keep the price paid" | snapshot `unit_price` on the item |
| "A payment request may be retried" | `UNIQUE (idempotency_key)` on `payments` |
| "Two users edit the same record" | `version` column for optimistic locking |

## What belongs inside an entity or class

One test decides most cases: **does this fact describe this thing alone, and does it change when this thing changes?** If yes, keep it. If it is another thing's fact, or can be computed, leave it out.

| Keep inside | Reason | Leave out | Put it here instead |
|---|---|---|---|
| Own facts (`status`, `created_at`, `qty`) | they describe this row only | copies of another entity (`customer_name` on an order) | join by id; copy only as a snapshot of history |
| A system-generated **id** | it never changes and means nothing | business data as the key (email, phone) | `UNIQUE` constraint on the business value |
| **Foreign-key ids** (`customer_id`) | one cheap, enforceable link | a whole `Customer` object inside `Order` | load by id when needed |
| A **status enum** with its legal moves | invalid states cannot be written | free-text status, or flags `isPaid`, `isShipped`, `isCancelled` | one enum, one transition method |
| **Value objects** (`Money`, `Address`) | they validate themselves and travel together | `double price` beside a loose `String currency` | an immutable `Money(amount, currency)` |
| Own children of the aggregate (items of an order), exposed read-only | they change only through the owner | another aggregate's list (`customer.orders`) | query by foreign key |
| `created_at`, `updated_at`, `version` | audit and concurrency | a long audit story in the entity | a separate audit or history table |
| **Rules that guard its own data** (`addItem`, `moveTo`) | the class protects its invariants | repositories, HTTP clients, payment gateways | a service that uses the entity |
| Nothing derived | a stored derived value drifts | `total`, `age`, `itemCount` | a method, a generated column or a query |
| Nothing presentation-only | storage and display change independently | formatted dates, display names, JSON annotations | a DTO at the API boundary |

> [!IMPORTANT]
> **An aggregate is a group of rows that must change together atomically.** Keep its children inside it and refer to every other aggregate by id. `Order` owns `OrderItem`; `Order` only knows the `customer_id`.

### The same rules as Java classes

```java
// Value object: immutable, equal by value, validates itself, has no id.
record Money(long minor, String currency) {
    Money {
        if (minor < 0) throw new IllegalArgumentException("money cannot be negative");
        Objects.requireNonNull(currency, "currency");
    }
    static Money inr(long rupees) { return new Money(rupees * 100, "INR"); }
    Money plus(Money other) {
        if (!currency.equals(other.currency)) throw new IllegalArgumentException("currency mismatch");
        return new Money(minor + other.minor, currency);
    }
    Money times(int qty) { return new Money(minor * qty, currency); }
}

// Status as an enum with the legal moves next to it.
enum OrderStatus {
    CREATED, PAID, SHIPPED, CANCELLED;
    boolean canMoveTo(OrderStatus next) {
        return switch (this) {
            case CREATED -> next == PAID || next == CANCELLED;
            case PAID -> next == SHIPPED || next == CANCELLED;
            case SHIPPED, CANCELLED -> false;
        };
    }
}

// A line keeps the price paid and the product id, not a Product object.
record OrderItem(long productId, int qty, Money unitPrice) {
    OrderItem { if (qty <= 0) throw new IllegalArgumentException("qty must be positive"); }
    Money lineTotal() { return unitPrice.times(qty); }   // derived: a method, not a field
}

class Order {
    private final UUID id = UUID.randomUUID();
    private final long customerId;                        // an id, not a Customer object
    private final List<OrderItem> items = new ArrayList<>();
    private OrderStatus status = OrderStatus.CREATED;
    private final Instant createdAt = Instant.now();

    Order(long customerId) { this.customerId = customerId; }

    void addItem(long productId, int qty, Money priceNow) {
        if (status != OrderStatus.CREATED) throw new IllegalStateException("items can change only while CREATED");
        items.add(new OrderItem(productId, qty, priceNow));   // snapshot of the price at order time
    }
    Money total() { return items.stream().map(OrderItem::lineTotal).reduce(Money.inr(0), Money::plus); }
    void moveTo(OrderStatus next) {
        if (!status.canMoveTo(next)) throw new IllegalStateException(status + " -> " + next + " is not allowed");
        status = next;
    }
    OrderStatus status() { return status; }
    List<OrderItem> items() { return List.copyOf(items); }    // callers cannot edit the list
}
```

The version to avoid compiles just as well, which is the problem:

```java
class BadOrder {
    public Object customer;                          // whole object graph instead of an id
    public String customerName;                      // copy that goes stale
    public double total;                             // derived, and floating-point money
    public String status;                            // any text is accepted
    public boolean isPaid, isShipped, isCancelled;   // 8 combinations, 4 of them legal
    public List<BadOrder> otherOrders;               // another aggregate's data
}
```

Driving the good version:

```java
Order order = new Order(1L);
order.addItem(10L, 2, catalogPrice.get(10L));   // 120 x 2
order.addItem(11L, 5, catalogPrice.get(11L));   //  20 x 5
catalogPrice.put(10L, Money.inr(150));          // the catalogue price changes later
order.moveTo(OrderStatus.PAID);
order.moveTo(OrderStatus.SHIPPED);
order.moveTo(OrderStatus.CANCELLED);            // rejected
```

```text
total        = INR 340.00
after change = INR 340.00 (snapshot kept)
same Money   = true
status       = SHIPPED
rejected     : SHIPPED -> CANCELLED is not allowed
rejected     : items can change only while CREATED
rejected     : items() is read-only
rejected     : currency mismatch
```

## Entity, value object, DTO, service

| Kind | Has an id | Mutable | Stored as | Example |
|---|---|---|---|---|
| **Entity** | yes | yes, through its own methods | a table row | `Order`, `Customer` |
| **Value object** | no, equal by value | no | columns inside the owner's row | `Money`, `Address`, `DateRange` |
| **DTO** | no | no | never stored; crosses the API boundary | `OrderResponse` |
| **Service** | no | stateless | not stored | `PaymentService` |

Behaviour that needs several entities or an outside system (charge a card, send an email) goes in a **service**. Behaviour that protects one entity's own data goes **inside** that entity.

## Keys

| Choice | Guidance |
|---|---|
| Primary key | a **system-generated** id; business data such as email changes and is reused |
| Business uniqueness | a separate `UNIQUE` constraint (`email`, `idempotency_key`, `order_number`) |
| `BIGINT AUTO_INCREMENT` | 8 bytes, ordered, cheap in every secondary index; ids are guessable and need one writer to hand them out |
| UUID | generated anywhere without coordination, not guessable; store as `BINARY(16)` (16 bytes) instead of `CHAR(36)` (36 bytes) |
| Composite key | the natural key of a junction table: `PRIMARY KEY (order_id, product_id)` |

> [!WARNING]
> **Email, phone and username are not primary keys.** They change, get reused, and are copied into every child table that references the row. Use a surrogate id and `UNIQUE (email)`.

## Relationships

| Relationship | How to model it | Example |
|---|---|---|
| One-to-many | foreign key on the **many** side | `orders.customer_id -> customers.id` |
| Many-to-many | a **junction table**, with its own attributes | `order_items(order_id, product_id, qty, unit_price)` |
| One-to-one | rare: usually merge into one table | `users` and `user_profiles`; split only for large rarely-read columns or separate access rules |
| Self-reference | foreign key to the same table | `employees.manager_id -> employees.id` |

A foreign key lets the database refuse an order for a customer that does not exist (`ERROR 1452`) and a delete of a customer that still has orders (`ERROR 1451`). At very large scale some companies drop foreign keys and enforce the rules in code or batch checks; that is a trade-off to name, not a default.

```sql
SELECT e.name AS employee, m.name AS manager
FROM employees e LEFT JOIN employees m ON m.id = e.manager_id ORDER BY e.id;
```

| employee | manager |
|---|---|
| Meera | NULL |
| Ravi | Meera |
| Sana | Meera |
| Tarun | Ravi |

## Columns and constraints

| Concern | Use | Avoid | Reason |
|---|---|---|---|
| Money | `DECIMAL(12,2)` plus a currency code, or integer minor units | `FLOAT`, `DOUBLE` | `0.1 + 0.2 = 0.3` is false for `DOUBLE` and true for `DECIMAL` |
| Time | store UTC; `DATETIME` for far-future dates, `TIMESTAMP` only when range permits | local-time strings | `TIMESTAMP` rejects `'2040-01-01 10:00:00'` with `ERROR 1292` |
| Status | `VARCHAR` + `CHECK (status IN (...))`, mirrored by a Java enum | free text | the database refuses `'paid it'` with `ERROR 3819` |
| Optional facts | `NULL` only when "unknown" is a real state | `NULL` as a default | every `NULL` needs handling in every query |
| Required facts | `NOT NULL` on everything that must exist | nullable by habit | invalid rows cannot be inserted |
| Rules on values | `CHECK (qty > 0)`, `CHECK (price >= 0)` | rules only in application code | every writer is covered, not only one service |
| Variable attributes | a `JSON` column for a truly variable bag | JSON for fields that are queried and joined | `attrs->>'$.color'` works, but such fields lose types and foreign keys |
| Lists | a child table with one row per value | `'1,2,3'` in one column | see 1NF in [Normalization](/notebook/mysql/normalization) |

## Columns that most tables need

| Column | Purpose | Detail |
|---|---|---|
| `created_at`, `updated_at` | audit and debugging | `updated_at DATETIME(3) ... ON UPDATE CURRENT_TIMESTAMP(3)` moves on every real change |
| `version INT` | optimistic locking | `UPDATE ... WHERE id = ? AND version = ?` changes 0 rows when someone else won |
| `idempotency_key` + `UNIQUE` | a retried request creates one row | the second insert fails with `ERROR 1062` |
| `deleted_at` | soft delete | needs a plan for `UNIQUE` columns, see below |

Optimistic locking, verified: two updates both read `version = 0`. The first sets `version = 1`. The second still says `WHERE version = 0`, matches nothing and changes nothing, so the application sees "0 rows updated" and reports a conflict.

```sql
UPDATE accounts SET balance = 150.00, version = version + 1 WHERE id = 1 AND version = 0;   -- 1 row
UPDATE accounts SET balance =  70.00, version = version + 1 WHERE id = 1 AND version = 0;   -- 0 rows
```

### Soft delete and unique columns

A plain `UNIQUE (email)` keeps blocking the address after the account is soft-deleted:

```sql
INSERT INTO users_soft (email) VALUES ('asha@example.com');
UPDATE users_soft SET deleted_at = NOW() WHERE email = 'asha@example.com';
INSERT INTO users_soft (email) VALUES ('asha@example.com');
-- ERROR 1062: Duplicate entry 'asha@example.com' for key 'users_soft.uq_email'
```

A stored generated column that is `NULL` for deleted rows, with the unique key on it, fixes this: a unique index allows many `NULL` values.

```sql
CREATE TABLE users_soft2 (
  id           BIGINT PRIMARY KEY AUTO_INCREMENT,
  email        VARCHAR(100) NOT NULL,
  deleted_at   DATETIME NULL,
  active_email VARCHAR(100) GENERATED ALWAYS AS (IF(deleted_at IS NULL, email, NULL)) STORED,
  UNIQUE KEY uq_active_email (active_email)
);
```

After the same three statements the old row is deleted, the new row is active, and a second active `asha@example.com` fails with `ERROR 1062`.

## Access patterns decide the indexes

An endpoint becomes a query, and the query's filter and sort order become an index. "Latest 10 orders of a customer" filters on `customer_id` and sorts on `created_at`:

```sql
SELECT id, created_at, total FROM orders_x WHERE customer_id = 7 ORDER BY created_at DESC LIMIT 10;
```

| Index | `Extra` in `EXPLAIN` (40,000 rows) |
|---|---|
| `(customer_id)` | `Using filesort` |
| `(customer_id, created_at)` | `Backward index scan` |

The composite index returns rows already in order, so no sort is needed. Equality columns come first and the sort column last. More on `EXPLAIN` in section 9 of the [MySQL cheat sheet](/notebook/cheat-sheets/sql).

## Normalize first, denormalize when measured

Start with each fact stored once (see [Normalization](/notebook/mysql/normalization)). Denormalize when a read path is measurably too slow after indexing, and when stale data is acceptable.

| Fits denormalization | Why |
|---|---|
| Analytics and reporting tables | read-only, rebuilt from the source |
| Audit logs and history | the row records what was true then |
| Feeds with counters (`like_count`) | one read instead of a count over millions of rows |
| Search indexes | built for lookups, not for writes |

The rule: keep a **normalized source of truth** plus a derived copy (cache, summary table, search index). Update the copy in the same transaction or rebuild it on a schedule, and keep a query that detects drift.

## Which kind of database

| Type | Pick when | Watch out |
|---|---|---|
| **Relational** (MySQL, Postgres) | the default: relationships, transactions, ad-hoc queries | one node's limits until sharded |
| Document (MongoDB) | records with very different shapes, a real schema-evolution need | joins and cross-document transactions are weak |
| Key-value (Redis, DynamoDB) | lookup by one key: sessions, caches, counters | no ad-hoc queries; not a replacement for SQL |
| Wide-column (Cassandra) | very high write volume, time-series, known query shapes | model one table per query |
| Graph (Neo4j) | relationship traversal is the main query | rarely the right answer in an interview |

## Sharding in one paragraph

Shard only when one node cannot hold the data or the traffic. Choose the shard key from the **main access pattern** (`user_id` for per-user data), so that most queries touch one shard. Cross-shard queries and joins are the expensive part. Sharding by **time range** concentrates all new writes on the newest shard, a hot shard, so it is an anti-pattern for write-heavy systems.

## Worked example: Order & Payment

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : "appears in"
    ORDERS ||--o{ PAYMENTS : "is paid by"
    CUSTOMERS {
        bigint id PK
        varchar email UK
        varchar name
        datetime created_at
    }
    PRODUCTS {
        bigint id PK
        varchar name
        decimal price
        char currency
    }
    ORDERS {
        bigint id PK
        bigint customer_id FK
        varchar status
        char currency
        int version
        datetime created_at
        datetime updated_at
    }
    ORDER_ITEMS {
        bigint order_id PK, FK
        bigint product_id PK, FK
        int qty
        decimal unit_price
        decimal line_total
    }
    PAYMENTS {
        bigint id PK
        bigint order_id FK
        varchar idempotency_key UK
        decimal amount
        varchar status
    }
```

Customers, products and orders are entities. `order_items` is the junction between orders and products and carries its own facts (`qty`, the `unit_price` snapshot). `payments` has a unique idempotency key. Every other relationship is a foreign-key id.

```sql
CREATE TABLE customers (
  id         BIGINT PRIMARY KEY AUTO_INCREMENT,
  email      VARCHAR(255) NOT NULL,
  name       VARCHAR(100) NOT NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_customers_email (email)
);
CREATE TABLE products (
  id       BIGINT PRIMARY KEY AUTO_INCREMENT,
  name     VARCHAR(100)  NOT NULL,
  price    DECIMAL(12,2) NOT NULL CHECK (price >= 0),
  currency CHAR(3)       NOT NULL DEFAULT 'INR'
);
CREATE TABLE orders (
  id          BIGINT PRIMARY KEY AUTO_INCREMENT,
  customer_id BIGINT      NOT NULL,
  status      VARCHAR(12) NOT NULL DEFAULT 'CREATED',
  currency    CHAR(3)     NOT NULL DEFAULT 'INR',
  version     INT         NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT chk_orders_status CHECK (status IN ('CREATED','PAID','SHIPPED','CANCELLED')),
  CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers (id),
  INDEX idx_orders_customer_created (customer_id, created_at)
);
CREATE TABLE order_items (
  order_id   BIGINT        NOT NULL,
  product_id BIGINT        NOT NULL,
  qty        INT           NOT NULL CHECK (qty > 0),
  unit_price DECIMAL(12,2) NOT NULL CHECK (unit_price >= 0),
  line_total DECIMAL(14,2) GENERATED ALWAYS AS (qty * unit_price) STORED,
  PRIMARY KEY (order_id, product_id),
  CONSTRAINT fk_items_order   FOREIGN KEY (order_id)   REFERENCES orders (id),
  CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products (id)
);
CREATE TABLE payments (
  id              BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_id        BIGINT        NOT NULL,
  idempotency_key VARCHAR(64)   NOT NULL,
  amount          DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  status          VARCHAR(10)   NOT NULL DEFAULT 'PENDING',
  created_at      DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT chk_payments_status CHECK (status IN ('PENDING','SUCCEEDED','FAILED')),
  UNIQUE KEY uq_payments_idem (idempotency_key),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders (id)
);
```

What each guard does against a real statement:

| Statement | Result |
|---|---|
| order with two items (2 x 120.00, 5 x 20.00), `SELECT SUM(line_total)` | `340.00`, no stored total to drift |
| `UPDATE orders SET status = 'PAID', version = version + 1 WHERE id = 1 AND version = 0` | 1 row, `updated_at` moves past `created_at` |
| the same update again for `'SHIPPED'` with `version = 0` | 0 rows, status stays `PAID` |
| second payment insert with key `pay-req-1` | `ERROR 1062` on `uq_payments_idem` |
| payment with status `'done'` | `ERROR 3819` on `chk_payments_status` |
| second customer with `asha@example.com` | `ERROR 1062` on `uq_customers_email` |

The composite index `idx_orders_customer_created` also serves the foreign key on `customer_id`, so no separate index on that column is created.

## Pitfalls

| Anti-pattern | Why it hurts | Fix |
|---|---|---|
| Email or phone as primary key | changes and reuse break every child table | surrogate id + `UNIQUE` |
| Customer name copied into every order | update anomaly, stale copies | `customer_id`, join; snapshot only when history matters |
| Stored `total`, `age`, `itemCount` | drifts the first time a code path forgets it | method, generated column or query |
| Boolean flag soup (`isPaid`, `isShipped`) | impossible combinations are representable | one status enum with legal transitions |
| `double` for money | rounding errors | `DECIMAL` or minor units + currency |
| `customer.orders` list inside `Customer` | loads unbounded data, couples aggregates | query orders by `customer_id` |
| Comma-separated values in a column | no index, no constraint, wrong `LIKE` matches | child table |
| Abstract names (`Item`, `Data`, `Entity`) | hides what the thing is | domain nouns (`OrderItem`, `Payment`) |
| Joins for every report on the hot path | slow reads | index first, then a derived read model |
| Time-range sharding for writes | one hot shard | shard by the main access key |

## Interview questions

<details>
<summary>In an LLD round the first sketch is `Order { Customer customer; List&lt;Payment&gt; payments; double total; String status; }`. What would a reviewer push back on?</summary>

Four problems. `Customer customer` pulls another aggregate into `Order`: keep `customerId` and load the customer when needed. `payments` is a separate lifecycle with its own idempotency, so it is its own entity keyed by `order_id`. `total` is derived and `double` is wrong for money: compute it from items and use a `Money` value object. `String status` accepts any text: use an enum with the legal transitions inside `Order`.
</details>

<details>
<summary>A schema uses `email` as the primary key of `users`. A user changes address. What happens, and what is the design instead?</summary>

Every child table that stores `user_email` must be updated in the same transaction, or the foreign keys break, and any code that cached the old value goes stale. The design is a system-generated `id` as primary key, children referencing `user_id`, and `UNIQUE (email)` for the business rule. Changing the email then updates one row.
</details>

<details>
<summary>`users` has `UNIQUE (email)` and soft delete through `deleted_at`. A user deletes the account and signs up again with the same email and gets `ERROR 1062`. How is it fixed?</summary>

The soft-deleted row still occupies the unique key. Add a stored generated column `active_email` defined as `IF(deleted_at IS NULL, email, NULL)` and put the unique key on it. Deleted rows hold `NULL`, and a unique index allows many `NULL` values, so only one active row per email can exist while deleted rows keep their history.
</details>

<details>
<summary>A client retries a payment request after a timeout, and the customer is charged twice. What in the data model prevents it?</summary>

An `idempotency_key` column on `payments` with a `UNIQUE` constraint. The client sends the same key on every retry, so the second insert fails with `ERROR 1062` (or is skipped with `INSERT IGNORE`), and the service returns the stored result of the first attempt. The database enforces the rule even when two requests race.
</details>

<details>
<summary>"Show the latest 10 orders of a customer" is slow on a large `orders` table that already has an index on `customer_id`. What is wrong and what is the fix?</summary>

The index finds the customer's rows but the `ORDER BY created_at DESC` still sorts them: `EXPLAIN` shows `Using filesort`. A composite index `(customer_id, created_at)` stores each customer's rows in time order, so the query reads the last 10 entries and `EXPLAIN` shows `Backward index scan`.
</details>

<details>
<summary>Students enrol in courses and receive a grade for each enrolment. Where does the grade go?</summary>

It describes the pair (student, course), not either one alone, so it lives in the junction table `enrollments(student_id, course_id, grade)` with `PRIMARY KEY (student_id, course_id)`. Putting it in `students` or `courses` would force a list or a repeating group.
</details>

<details>
<summary>A feed shows a like count per post. Store `like_count` on `posts`, or count rows in `likes`?</summary>

Keep `likes(post_id, user_id)` with a composite primary key as the source of truth, because it also stops a user liking twice. Counting millions of rows per page view is too slow, so a `like_count` on `posts` is a justified denormalization, updated in the same transaction as the like row, with a periodic job comparing it to `COUNT(*)` to detect drift.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Requirements, then entities, then access patterns | the model follows the queries, not the other way round |
| Surrogate id + `UNIQUE` on business keys | business data changes, ids do not |
| Refer to other aggregates by id | one change boundary per aggregate, no unbounded graphs |
| Status is an enum with legal moves | invalid states cannot be written |
| Never store what can be computed | a stored derived value drifts |
| Snapshot only what must show history | `unit_price` on the item survives a repricing |
| Constraints are part of the model | the database refuses bad data from every writer |
| Normalize first, denormalize measured | a copy needs a source of truth and a drift check |

**Related:** [Normalization](/notebook/mysql/normalization) · [MySQL cheat sheet](/notebook/cheat-sheets/sql) · [LLD cheat sheet](/notebook/system-design/practice/lld/cheatsheet) · [Hello Interview: data modeling](https://www.hellointerview.com/learn/system-design/core-concepts/data-modeling)
