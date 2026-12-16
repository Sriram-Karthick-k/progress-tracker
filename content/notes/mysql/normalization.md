# 3. Normalization — Anomalies, 1NF to BCNF, Snapshots & When to Denormalize

Normalization stores every fact **once**, so a change is one `UPDATE` and the database cannot contradict itself. It is the reason a `customers` table exists instead of a city typed into every order line.

> [!TIP]
> **TL;DR: the 30-second interview answer**
> - Every non-key column must depend on **the key, the whole key, and nothing but the key**: 1NF (atomic values), 2NF (no partial dependency), 3NF (no transitive dependency). BCNF closes the last gap.
> - Duplicated facts cause **update, insert and delete anomalies**. The cure is more tables joined by **foreign keys**.
> - Design to **3NF by default**. Denormalize only a measured read path, keep the normalized tables as the source of truth, and remember that a **price snapshot** on an order line is history, not redundancy.

## Normalization at a glance

```mermaid
mindmap
  root((Normalization))
    Why
      One fact in one place
      Update anomaly
      Insert anomaly
      Delete anomaly
    Normal forms
      1NF atomic values
      2NF whole key
      3NF nothing but the key
      BCNF every determinant is a key
    Tools
      Primary key
      Foreign key
      Unique and check
    Trade-offs
      More joins
      Snapshot columns
      Denormalize on purpose
```

## Mental model: split by who owns the fact

```mermaid
flowchart LR
    F["order_lines_flat<br/>one wide table"]:::bad
    F --> C[customers<br/>name, city]:::good
    F --> P[products<br/>name, price]:::good
    F --> O[orders<br/>customer_id]:::good
    F --> I[order_items<br/>qty, price_paid]:::good
    O -->|customer_id| C
    I -->|order_id| O
    I -->|product_id| P
    classDef bad  fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
```

Each fact moves to the table whose key determines it: a city belongs to a customer, a product name to a product, a quantity to the pair (order, product). The wide table is rebuilt at any time with joins, and nothing is lost.

## Why: the three anomalies

One wide table holds everything about an order line. The primary key is `(order_id, product_id)`.

```sql
CREATE TABLE order_lines_flat (
  order_id      INT,
  product_id    INT,
  customer_id   INT,
  customer_name VARCHAR(40),
  customer_city VARCHAR(40),
  product_name  VARCHAR(40),
  unit_price    DECIMAL(10,2),
  qty           INT,
  PRIMARY KEY (order_id, product_id)
);
```

| order_id | product_id | customer_id | customer_name | customer_city | product_name | unit_price | qty |
|---|---|---|---|---|---|---|---|
| 1 | 10 | 1 | Asha | Chennai | Notebook | 120.00 | 2 |
| 1 | 11 | 1 | Asha | Chennai | Pen | 20.00 | 5 |
| 2 | 10 | 2 | Bilal | Mumbai | Notebook | 120.00 | 1 |
| 3 | 10 | 1 | Asha | Chennai | Notebook | 120.00 | 4 |
| 3 | 12 | 1 | Asha | Chennai | Backpack | 1500.00 | 1 |

Asha's name and city are stored in four rows, the Notebook's name and price in three. That repetition breaks in three ways.

**Update anomaly.** A change that touches one row instead of all of them leaves two answers.

```sql
UPDATE order_lines_flat SET customer_city = 'Pune' WHERE order_id = 1 AND product_id = 10;
SELECT customer_city, COUNT(*) AS line_count FROM order_lines_flat
WHERE customer_id = 1 GROUP BY customer_city ORDER BY customer_city;
```

| customer_city | line_count |
|---|---|
| Chennai | 3 |
| Pune | 1 |

**Insert anomaly.** A product cannot exist until some order contains it.

```sql
INSERT INTO order_lines_flat (product_id, product_name, unit_price) VALUES (13, 'Desk lamp', 900.00);
```

```text
ERROR 1364 (HY000): Field 'order_id' doesn't have a default value
```

**Delete anomaly.** Removing Bilal's only order removes Bilal.

```sql
DELETE FROM order_lines_flat WHERE order_id = 2;
SELECT COUNT(*) AS bilal_rows_left FROM order_lines_flat WHERE customer_id = 2;
```

| bilal_rows_left |
|---|
| 0 |

The customer, the city and the fact that Bilal ever existed are gone with the row.

## Functional dependencies: the vocabulary

`A -> B` reads "A determines B": one value of A never maps to two values of B. A column (or set of columns) that determines the whole row is a **candidate key**. Normal forms are rules about which dependencies are allowed.

The flat table's dependencies:

| Dependency | Meaning |
|---|---|
| `(order_id, product_id) -> qty` | the quantity belongs to the pair |
| `product_id -> product_name, unit_price` | a product has one name and one list price |
| `order_id -> customer_id` | an order belongs to one customer |
| `customer_id -> customer_name, customer_city` | a customer has one name and one city |

A suspected dependency is tested with `COUNT(DISTINCT ...)`. A returned row is a counter-example, so the dependency does not hold.

```sql
SELECT customer_id FROM order_lines_flat
GROUP BY customer_id HAVING COUNT(DISTINCT customer_name, customer_city) > 1;
```

After the partial update above this returns `customer_id = 1`. On the original data it returns an empty set, and so does the same check for `product_id -> product_name, unit_price`.

> [!IMPORTANT]
> **Data can disprove a dependency but never prove one.** An empty result only says the current rows agree. The business rule ("a customer has one city") is what makes the dependency real, and a constraint is what enforces it.

## 1NF: one value per cell

A table is in **1NF** when every cell holds a single atomic value, there are no repeating groups (`phone1`, `phone2`, `phone3`), and each row is identified by a key.

A comma-separated column breaks it:

```sql
CREATE TABLE customers_bad (customer_id INT PRIMARY KEY, name VARCHAR(40), phones VARCHAR(100));
INSERT INTO customers_bad VALUES (1, 'Asha', '9876543210,9123456789'), (2, 'Bilal', '9812345678');

SELECT name FROM customers_bad WHERE phones = '9123456789';
SELECT name FROM customers_bad WHERE phones LIKE '%98%' ORDER BY name;
```

The first query returns an empty set. The second returns both Asha and Bilal, because `%98%` matches any phone containing `98`. `FIND_IN_SET('9123456789', phones) > 0` does find Asha, but it applies a function to the column, so no index helps.

The fix is one row per value:

```sql
CREATE TABLE customer_phones (
  customer_id INT NOT NULL,
  phone       VARCHAR(15) NOT NULL,
  PRIMARY KEY (customer_id, phone)
);
INSERT INTO customer_phones VALUES (1, '9876543210'), (1, '9123456789'), (2, '9812345678');
SELECT customer_id FROM customer_phones WHERE phone = '9123456789';   -- 1
```

The composite primary key also stops the same phone being stored twice for one customer.

## 2NF: the whole key

A table is in **2NF** when it is in 1NF and no non-key column depends on only **part** of a composite key. A table whose primary key is one column is automatically in 2NF.

In the flat table the key is `(order_id, product_id)`, yet `product_name` and `unit_price` depend on `product_id` alone, and everything about the customer depends on `order_id` alone. Splitting off what each part of the key determines gives `products` and a table of orders:

```sql
SELECT DISTINCT order_id, customer_id, customer_name, customer_city
FROM order_lines_flat ORDER BY order_id;
```

| order_id | customer_id | customer_name | customer_city |
|---|---|---|---|
| 1 | 1 | Asha | Chennai |
| 2 | 2 | Bilal | Mumbai |
| 3 | 1 | Asha | Chennai |

The line-level repetition is gone, but Asha and Chennai still appear twice.

## 3NF: nothing but the key

A table is in **3NF** when it is in 2NF and no non-key column depends on another non-key column (a **transitive** dependency). In the table above, `customer_name` and `customer_city` depend on `customer_id`, which is not the key (`order_id`). They move to `customers`.

> [!TIP]
> **The one-line test:** every non-key column must depend on **the key** (1NF), **the whole key** (2NF) and **nothing but the key** (3NF).

## Migration: from the wide table to four tables

`INSERT ... SELECT DISTINCT` moves existing data into the new tables. Parents are created first, so the foreign keys always have something to point at.

```sql
CREATE TABLE products (
  product_id INT PRIMARY KEY,
  name       VARCHAR(40)   NOT NULL,
  price      DECIMAL(10,2) NOT NULL CHECK (price >= 0)
);
INSERT INTO products SELECT DISTINCT product_id, product_name, unit_price FROM order_lines_flat;

CREATE TABLE customers (
  customer_id INT PRIMARY KEY,
  name        VARCHAR(40) NOT NULL,
  city        VARCHAR(40) NOT NULL
);
INSERT INTO customers SELECT DISTINCT customer_id, customer_name, customer_city FROM order_lines_flat;

CREATE TABLE orders (
  order_id    INT PRIMARY KEY,
  customer_id INT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers (customer_id)
);
INSERT INTO orders SELECT DISTINCT order_id, customer_id FROM order_lines_flat;

CREATE TABLE order_items (
  order_id    INT NOT NULL,
  product_id  INT NOT NULL,
  qty         INT NOT NULL CHECK (qty > 0),
  price_paid  DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (order_id, product_id),
  FOREIGN KEY (order_id)   REFERENCES orders (order_id),
  FOREIGN KEY (product_id) REFERENCES products (product_id)
);
INSERT INTO order_items SELECT order_id, product_id, qty, unit_price FROM order_lines_flat;
```

Resulting rows: 3 products, 2 customers, 3 orders, 5 order items.

A **lossless** decomposition must rebuild the original rows exactly. A view joins the tables back into the wide shape, and `EXCEPT` in both directions proves it.

```sql
CREATE VIEW order_lines_v AS
SELECT o.order_id, i.product_id, c.customer_id, c.name AS customer_name, c.city AS customer_city,
       p.name AS product_name, i.price_paid AS unit_price, i.qty
FROM order_items i
JOIN orders o    ON o.order_id    = i.order_id
JOIN customers c ON c.customer_id = o.customer_id
JOIN products p  ON p.product_id  = i.product_id;

SELECT (SELECT COUNT(*) FROM (SELECT * FROM order_lines_flat EXCEPT SELECT * FROM order_lines_v) a) AS only_in_flat,
       (SELECT COUNT(*) FROM (SELECT * FROM order_lines_v EXCEPT SELECT * FROM order_lines_flat) b) AS only_in_view;
```

| only_in_flat | only_in_view |
|---|---|
| 0 | 0 |

## The anomalies are gone

| Anomaly | Normalized behaviour |
|---|---|
| Update | `UPDATE customers SET city = 'Pune' WHERE customer_id = 1` changes one row, and every order of Asha shows Pune |
| Insert | `INSERT INTO products VALUES (13, 'Desk lamp', 900.00)` and a customer with no orders both succeed |
| Delete | Deleting order 2 (items first, then the order) leaves Bilal in `customers` |

Constraints now protect the relationships that the wide table could not express:

| Statement | Result |
|---|---|
| `INSERT INTO orders VALUES (9, 99)` | `ERROR 1452`: no customer 99 |
| `DELETE FROM customers WHERE customer_id = 1` | `ERROR 1451`: orders still reference Asha (the default is `RESTRICT`) |
| `INSERT INTO order_items VALUES (1, 12, 0, 1500.00)` | `ERROR 3819`: `CHECK (qty > 0)` is violated |

InnoDB creates an index on every foreign-key column automatically. `SHOW INDEX FROM orders` lists `PRIMARY (order_id)` and `customer_id (customer_id)`, the second one not declared anywhere.

## BCNF: every determinant is a key

**BCNF** is a stricter 3NF: for every dependency `A -> B`, A must be a candidate key. 3NF makes an exception when B is part of a candidate key, and BCNF does not.

An enrollment table with these rules: a student has one instructor per course, and each instructor teaches exactly one course (`instructor -> course`).

```sql
CREATE TABLE enrollments (
  student    VARCHAR(20),
  course     VARCHAR(20),
  instructor VARCHAR(20),
  PRIMARY KEY (student, course)
);
INSERT INTO enrollments VALUES ('Asha','DB','Rao'), ('Bilal','DB','Rao'), ('Asha','OS','Iyer'), ('Chen','OS','Iyer');
```

The candidate keys are `(student, course)` and `(student, instructor)`. The table is in **3NF** because `course` is part of a candidate key, but not in **BCNF** because `instructor` alone is not a key, yet it determines `course`. The course of Rao is repeated for every student of Rao.

```sql
CREATE TABLE instructor_course (
  instructor VARCHAR(20) PRIMARY KEY,
  course     VARCHAR(20) NOT NULL
);
CREATE TABLE student_instructor (
  student    VARCHAR(20),
  instructor VARCHAR(20),
  PRIMARY KEY (student, instructor),
  FOREIGN KEY (instructor) REFERENCES instructor_course (instructor)
);
```

Joining the two tables rebuilds the original four rows (0 lost, 0 invented). Moving Rao to another course is one row: `UPDATE instructor_course SET course = 'SQL' WHERE instructor = 'Rao'` makes both of Rao's students show `SQL`.

> [!WARNING]
> **BCNF can lose a constraint.** The original table rejects a second DB instructor for Asha (`INSERT INTO enrollments VALUES ('Asha','DB','Sen')` fails with `ERROR 1062` on the key `(student, course)`). The split schema accepts `('Asha','Sen')` after `('Sen','DB')` exists in `instructor_course`, and Asha then has 2 DB instructors. No key expresses the rule any more, so it needs a query check or application code. This is why many designs stop at 3NF.

## What normalization does not remove

### A snapshot is history, not redundancy

`order_items.price_paid` looks like a copy of `products.price`. It is a different fact: the price **at the moment of purchase**.

```sql
UPDATE products SET price = 150.00 WHERE product_id = 10;

SELECT o.order_id, SUM(i.qty * i.price_paid) AS total_paid, SUM(i.qty * p.price) AS total_at_todays_price
FROM orders o JOIN order_items i ON i.order_id = o.order_id JOIN products p ON p.product_id = i.product_id
GROUP BY o.order_id ORDER BY o.order_id;
```

| order_id | total_paid | total_at_todays_price |
|---|---|---|
| 1 | 340.00 | 400.00 |
| 2 | 120.00 | 150.00 |
| 3 | 1980.00 | 2100.00 |

Without the snapshot, repricing a product rewrites every past invoice. The same reasoning applies to the shipping address at checkout, the tax rate on the invoice date and the product name on a receipt.

| Copy the value (snapshot) | Reference it (stay normalized) |
|---|---|
| Must show what was true then | Must show what is true now |
| Price paid, tax rate, address at checkout | Customer's current city, product's current name |

### A derived value can be generated

`qty * price_paid` is computed from columns of the same row. A **stored generated column** keeps it in the table and cannot drift.

```sql
ALTER TABLE order_items
  ADD COLUMN line_total DECIMAL(12,2) GENERATED ALWAYS AS (qty * price_paid) STORED;
```

| order_id | product_id | qty | price_paid | line_total |
|---|---|---|---|---|
| 1 | 10 | 2 | 120.00 | 240.00 |
| 1 | 11 | 5 | 20.00 | 100.00 |

Setting `qty = 3` for product 10 makes `line_total` 360.00 with no extra statement. Writing the column directly fails: `ERROR 3105: The value specified for generated column 'line_total' ... is not allowed`.

A generated column reads only its own row. An order total (a sum across rows) cannot be generated, so it is either computed in the query or stored as a deliberate denormalization.

## Denormalizing on purpose

Denormalization adds a redundant copy to make a read cheaper. The copy then has to be kept right by hand.

```sql
ALTER TABLE orders ADD COLUMN item_count INT NOT NULL DEFAULT 0;
UPDATE orders o SET item_count = (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.order_id);

-- later, a code path adds an item and forgets the counter
INSERT INTO order_items (order_id, product_id, qty, price_paid) VALUES (2, 11, 1, 20.00);

SELECT o.order_id, o.item_count AS stored_count, COUNT(i.product_id) AS actual_count
FROM orders o LEFT JOIN order_items i ON i.order_id = o.order_id
GROUP BY o.order_id, o.item_count
HAVING o.item_count <> COUNT(i.product_id);
```

| order_id | stored_count | actual_count |
|---|---|---|
| 2 | 1 | 2 |

The database accepted the insert and now holds two answers. Rules that keep a denormalized copy safe:

| Rule | Reason |
|---|---|
| Keep the normalized tables as the source of truth | the copy can always be rebuilt |
| Update the copy in the same transaction as the source | a crash cannot leave them apart |
| Keep a drift-check query like the one above | drift is found by a job, not by a customer |
| Prefer a cache, summary table or search index for reads | the redundant data lives outside the core schema |
| Denormalize after measuring with `EXPLAIN` | an index often removes the need |

Good fits: analytics tables, audit logs, read-heavy feeds and search indexes. MySQL has no built-in materialized views, so a summary table refreshed by a job (or a cache) plays that role.

## Choosing: split, snapshot, derive or denormalize

```mermaid
flowchart TD
    A{{"A value is stored in 2+ places"}} --> B{"Must it show what was true at a past moment?"}
    B -->|yes| S["Keep the copy: snapshot<br/>price_paid, address at checkout"]:::good
    B -->|no| C{"Computed from columns of the same row?"}
    C -->|yes| G["Generated column or query"]:::good
    C -->|no| D{"Does it follow its owner when the owner changes?"}
    D -->|yes| N["Own table + foreign key<br/>customers, products"]:::good
    D -->|no| E{"Measured slow read, indexes exhausted?"}
    E -->|yes| X["Denormalize a copy<br/>+ drift check"]:::warn
    E -->|no| N
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
```

The first question separates history (copy it) from current state (reference it). Denormalization is the last branch, never the first.

## Symptom to violation

| Symptom | Violation | Fix |
|---|---|---|
| Same city or name typed on many rows | 3NF (transitive) | own table for the owner of the fact |
| Product name and price repeated per order line | 2NF (partial) | `products` table |
| A column holds `1,2,3` or `phone1`, `phone2` | 1NF | child table, one row per value |
| Totals differ between two reports | stored derived value drifted | generated column, or compute in the query |
| Old invoices change when the catalogue changes | missing snapshot | `price_paid` on the line |
| One fact has two answers after a partial update | update anomaly | normalize, add the foreign key |

## Pitfalls

> [!WARNING]
> **Normalize by dependency, not by table count.** Splitting a column into its own table without a dependency behind it adds a join and no integrity. A `country_code` that is only a label, never updated and never queried alone, can stay in the row.

> [!WARNING]
> **A foreign key needs matching types and a parent row first.** Load parents before children, and expect `ERROR 1452` (no parent) on insert and `ERROR 1451` (children exist) on delete.

> [!IMPORTANT]
> **Keep the dependency in the schema, not only in a comment.** `PRIMARY KEY`, `UNIQUE`, `FOREIGN KEY` and `CHECK` turn a business rule into something the database refuses to break.

## Interview questions

<details>
<summary>A `users` table stores `pin_code` and `city`, and the business rule is that a pin code always belongs to one city. Which normal form is broken and what changes?</summary>

`pin_code -> city` is a dependency between two non-key columns, so `city` depends on the key only through `pin_code`: a **transitive dependency**, which violates 3NF. Move it to `pincodes(pin_code PRIMARY KEY, city)` and keep `pin_code` as a foreign key in `users`. The split pays off when the rule is stable and the city is shown in many places; if cities rarely change and are display-only, keeping the column can be a fair trade.
</details>

<details>
<summary>Marketing renames a product, and last year's invoices must still show the old name and price. The order line currently stores only `product_id`. What is the fix?</summary>

The order line needs a **snapshot**: `price_paid`, and the product name if invoices print it. That is history, a different fact from the current catalogue, so it is not a normalization violation. Without it, one `UPDATE products` rewrites every past invoice. The rule: copy when the value must show what was true then, reference when it must follow the source.
</details>

<details>
<summary>A report joins six tables and is slow. A teammate wants to denormalize today. What is the sequence?</summary>

First measure with `EXPLAIN`: a missing composite index on the join and filter columns is the usual cause. If it is still slow, add a read-side copy (summary table, cache or search index) built from the normalized tables, update it in the same transaction or rebuild it on a schedule, and add a query that detects drift. The normalized tables stay the source of truth, so the copy can be dropped and rebuilt.
</details>

<details>
<summary>An `orders.total` column is maintained by application code, and support finds orders where `total` differs from the sum of their lines. Why, and what are the options?</summary>

`total` is derived data stored by hand, so any code path that changes a line without updating it creates drift (same mechanism as the `item_count` example above). A generated column cannot help because it reads only its own row, not other rows. Options: compute the sum in the query; or make the order immutable after checkout, store the total once at that moment and treat it as a snapshot; or update both in one transaction with a drift-check job.
</details>

<details>
<summary>`enrollments(student, course, instructor)` has primary key `(student, course)` and the rule `instructor -> course`. Is it in 3NF? In BCNF?</summary>

3NF yes: `course` is part of the candidate key `(student, instructor)`, which is the exception 3NF allows. BCNF no: `instructor` determines `course` but is not a key. Splitting into `instructor_course` and `student_instructor` fixes the repetition and rebuilds the original rows, but the rule "one instructor per student per course" is no longer enforced by a key, so the split schema accepts a second DB instructor for the same student.
</details>

<details>
<summary>A table has a single-column primary key. Can it violate 2NF? Can it violate 3NF?</summary>

It cannot violate 2NF: a partial dependency needs a composite key to be partial about. It can violate 3NF, because a non-key column can still depend on another non-key column (`city` through `pin_code`, `customer_name` through `customer_id`).
</details>

<details>
<summary>A teammate stores tags as `'3,17,42'` in one `VARCHAR` and filters with `FIND_IN_SET`. What breaks as the data grows?</summary>

It violates 1NF. `FIND_IN_SET` applies a function to the column, so no index can serve the filter; nothing stops a tag id that does not exist; and counting posts per tag needs string splitting. The fix is a junction table `post_tags(post_id, tag_id)` with a composite primary key and foreign keys to both parents, which is also how many-to-many relationships are modelled.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Key, whole key, nothing but the key | it is the 1NF to 3NF test in one sentence |
| 2NF only matters with a composite key | a partial dependency needs a part to depend on |
| A decomposition must be lossless | a join of the parts must rebuild the original rows exactly |
| A snapshot is not redundancy | it records history that the source table forgets |
| BCNF can lose a constraint | the split tables cannot express a rule that crossed them |
| Denormalize last, measured, with a drift check | the database no longer guards a copied fact |
| Constraints are part of the design | `UNIQUE`, `FOREIGN KEY` and `CHECK` make the rules enforceable |

**Related:** [MySQL cheat sheet](/notebook/cheat-sheets/sql) · [Data modeling cheat sheet](/notebook/cheat-sheets/data-modeling) · [MySQL plan](/notebook/mysql/plan) · [Recall cards](/notebook/mysql/cards)
