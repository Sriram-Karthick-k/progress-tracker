# 4. MySQL Cheat Sheet — Queries, Joins, Windows, Data Changes, Transactions, Indexes & Interview Patterns

One page, in the order it is learned: reading rows, grouping, joins, subqueries, window functions, functions, defining and changing data (including `TRUNCATE`), transactions and locking, indexes and `EXPLAIN`, then the interview patterns. MySQL 8.4 syntax; every example runs against the sample data below, and results are shown where they teach something.

> [!NOTE]
> **Every query on this page was run on MySQL 8.4.13, and the output shown is the real output.** Where Postgres differs, a short "Postgres:" note sits beside the query. Those notes come from the original sheet and were not re-run. A few sentences marked *(manual)* describe documented behaviour that was not run here. The `rows` figures in `EXPLAIN` output are the optimizer's estimates and change slightly from one load of the data to the next.

## Sample data

Run this once on MySQL 8.4. The same script is in `playground/mysql-practice/seed/01-small-tables.sql`, which also builds the extra tables used further down (`products`, `order_items`, `employees`, `daily_sales`, `logins`).

```sql
CREATE TABLE customers (
    customer_id  INT PRIMARY KEY,
    name         VARCHAR(50),
    city         VARCHAR(50),          -- some NULLs
    signup_date  DATE
);

CREATE TABLE orders (
    order_id     INT PRIMARY KEY,
    customer_id  INT,
    order_date   DATETIME,             -- has a time part on purpose (see the BETWEEN trap)
    amount       DECIMAL(10,2),        -- some NULLs
    status       VARCHAR(20),          -- 'completed' / 'pending' / 'cancelled'
    FOREIGN KEY (customer_id) REFERENCES customers (customer_id)
);

INSERT INTO customers VALUES
    (1, 'Aarav',   'Chennai',   '2023-01-10'),
    (2, 'Diya',    'Bengaluru', '2023-02-14'),
    (3, 'Rohan',   'Chennai',   '2023-03-05'),
    (4, 'Meera',   NULL,        '2023-04-20'),
    (5, 'Karthik', 'Mumbai',    '2023-05-18'),
    (6, 'Sana',    'Bengaluru', '2023-06-25'),
    (7, 'Vikram',  'Chennai',   '2023-07-30'),
    (8, 'Priya',   NULL,        '2023-09-12');

INSERT INTO orders VALUES
    (1,  1, '2024-01-05 10:15:00', 5000, 'completed'),
    (2,  1, '2024-02-11 18:40:00', 3000, 'completed'),
    (3,  2, '2024-01-20 09:05:00', 8000, 'completed'),
    (4,  2, '2024-02-02 14:30:00', NULL, 'completed'),
    (5,  3, '2024-02-15 11:00:00', 2000, 'pending'),
    (6,  3, '2024-03-03 16:20:00', 4500, 'completed'),
    (7,  7, '2024-02-25 12:45:00', 1000, 'cancelled'),
    (8,  5, '2024-03-10 08:50:00', 7000, 'completed'),
    (9,  5, '2024-03-18 19:10:00', 6000, 'pending'),
    (10, 6, '2024-03-22 13:25:00', 9000, 'completed'),
    (11, 4, '2024-03-27 17:35:00', NULL, 'cancelled'),
    (12, 2, '2024-03-31 15:30:00', 3500, 'completed');
```

- Priya (id 8) has no orders.
- Meera (id 4) has a NULL city and only a cancelled order.
- Orders 4 and 11 have a NULL amount.
- 12 orders total; 10 have a non-NULL amount (sum 49000, avg 4900).
- The dates are invented. The original sheet had none.

**Postgres:** there is no `DATETIME` type, so use `TIMESTAMP`.



## The order a query runs in

You write `SELECT` first, but the database starts at `FROM`. That is why `WHERE` cannot see a `SELECT` alias or an aggregate, and `HAVING` can.

| Step | Clause | What happens |
|---|---|---|
| 1 | `FROM / JOIN` | gather + combine tables |
| 2 | `WHERE` | filter rows (no aggregates yet) |
| 3 | `GROUP BY` | form groups |
| 4 | `HAVING` | filter groups (aggregates OK) |
| 5 | `SELECT` | compute columns / window functions |
| 6 | `ORDER BY` | sort |
| 7 | `LIMIT / OFFSET` | cap |



## 1. Reading data

### SELECT / FROM — pick columns

SELECT chooses the columns, FROM chooses the table. `*` means all columns.

```sql
SELECT name, city FROM customers;
```

| name | city |
|---|---|
| Aarav | Chennai |
| Diya | Bengaluru |
| Rohan | Chennai |
| Meera | NULL |
| Karthik | Mumbai |
| Sana | Bengaluru |
| Vikram | Chennai |
| Priya | NULL |

**What to notice.** Text values use single quotes (`'Chennai'`). MySQL also accepts double quotes for text, but Postgres reads double quotes as a column name, so single quotes run on both. MySQL quotes a column or table name with backticks, which you need only for reserved words such as `order`.



### WHERE — pick rows

Keeps only rows where the condition is TRUE. Operators: `=`, `<>` (not equal; `!=` also works), `>`, `<`, `>=`, `<=`.

```sql
SELECT order_id, amount, status
FROM orders
WHERE status = 'completed' AND amount < 6000;
```

| order_id | amount | status |
|---|---|---|
| 1 | 5000.00 | completed |
| 2 | 3000.00 | completed |
| 6 | 4500.00 | completed |
| 12 | 3500.00 | completed |

**What to notice.** Order 4 (completed but NULL amount) is absent — a comparison with NULL is never TRUE. The same query without `status = 'completed'` would also return the pending and cancelled orders: check that every condition in the question is in the query.



### NULL — 'unknown', not zero

NULL means unknown. ANY comparison with NULL is 'unknown' (not true), so those rows are silently dropped — and `= NULL` never works.

_WRONG — returns 0 rows_

```sql
SELECT * FROM orders WHERE amount = NULL;
```

_0 rows (`= NULL` is never true)_

_RIGHT — use IS NULL_

```sql
SELECT name FROM customers WHERE city IS NULL;
```

| name |
|---|
| Meera |
| Priya |

_MySQL shortcut — `<=>` is a null-safe equals_

```sql
SELECT order_id FROM orders WHERE amount <=> NULL;
```

| order_id |
|---|
| 4 |
| 11 |

**What to notice.** Rule: never use `= NULL` or `<> NULL`. Always `IS NULL` / `IS NOT NULL`. `<=>` works only in MySQL. **Postgres:** `IS NOT DISTINCT FROM` does the same job.



### COALESCE / NULLIF — NULL utilities

COALESCE(a, b, …) returns the first value that is not NULL, reading left to right. NULLIF(a, b) returns NULL if a equals b.

```sql
SELECT order_id, COALESCE(amount, 0) AS amount_or_zero
FROM orders WHERE order_id IN (3, 4, 11);
```

| order_id | amount_or_zero |
|---|---|
| 3 | 8000.00 |
| 4 | 0.00 |
| 11 | 0.00 |

**What to notice.** NULLIF is how you dodge a divide-by-zero: `x / NULLIF(divisor, 0)`. MySQL returns NULL for `5 / 0` in a SELECT (with a warning), but an `UPDATE` or `INSERT` that divides by zero fails in strict mode with `ERROR 1365 (22012): Division by 0`, so NULLIF is the safe habit there. **Postgres:** `5 / 0` raises an error everywhere, so NULLIF is needed.

_MySQL's two-argument shortcuts — IFNULL and IF_

```sql
SELECT order_id, IFNULL(amount, 0) AS amt, IF(amount > 4000, 'big', 'small') AS size
FROM orders WHERE order_id IN (1, 2, 4);
```

| order_id | amt | size |
|---|---|---|
| 1 | 5000.00 | big |
| 2 | 3000.00 | small |
| 4 | 0.00 | small |

**What to notice.** `IFNULL(a, b)` is `COALESCE` with exactly two arguments. `IF(cond, a, b)` is a one-line `CASE`. A NULL condition counts as false, so order 4 (NULL amount) is 'small' here; a real `CASE` with an `IS NULL` branch (below) is needed to label it 'unknown'. Both are MySQL spellings; `COALESCE` and `CASE` run on every database.



### CASE WHEN — if / else inside a query

CASE checks its WHEN lines from top to bottom and uses the first one that is true. It can sit anywhere a value can: in SELECT, in WHERE, in ORDER BY, or inside an aggregate (section 2).

```sql
SELECT order_id,
       CASE
         WHEN amount > 4000  THEN 'big'
         WHEN amount <= 4000 THEN 'small'
         WHEN amount IS NULL THEN 'unknown'
       END AS size
FROM orders;
```

| order_id | size |
|---|---|
| 1 | big |
| 2 | small |
| 3 | big |
| 4 | unknown |
| 5 | small |
| 6 | big |
| 7 | small |
| 8 | big |
| 9 | big |
| 10 | big |
| 11 | unknown |
| 12 | small |

**What to notice.** A NULL amount makes both comparisons 'unknown', so it falls through to the `IS NULL` line. If you write only `WHEN amount > 4000 THEN 'big' ELSE 'small'`, the NULL orders (4 and 11) are labelled 'small', which is wrong. A row that matches no WHEN and has no ELSE gets NULL.



### AND · OR · IN · BETWEEN

IN (...) is shorthand for many ORs. BETWEEN a AND b includes both ends. AND binds tighter than OR — parenthesize when mixing.

```sql
SELECT name, city FROM customers WHERE city IN ('Chennai','Mumbai');
```

| name | city |
|---|---|
| Aarav | Chennai |
| Rohan | Chennai |
| Karthik | Mumbai |
| Vikram | Chennai |

_BETWEEN is inclusive_

```sql
SELECT order_id, amount FROM orders WHERE amount BETWEEN 3000 AND 7000;
```

| order_id | amount |
|---|---|
| 1 | 5000.00 |
| 2 | 3000.00 |
| 6 | 4500.00 |
| 8 | 7000.00 |
| 9 | 6000.00 |
| 12 | 3500.00 |

_AND binds tighter than OR — the brackets change the answer_

```sql
-- reads as: completed, OR (pending AND amount > 5000)  -> 9 rows
SELECT COUNT(*) FROM orders
WHERE status = 'completed' OR status = 'pending' AND amount > 5000;

-- reads as: (completed OR pending), AND amount > 5000  -> 4 rows
SELECT COUNT(*) FROM orders
WHERE (status = 'completed' OR status = 'pending') AND amount > 5000;
```

_BETWEEN on a date-time column — the end-of-day trap_

```sql
-- misses order 12 (placed 2024-03-31 15:30): the end '2024-03-31' means 00:00:00 that day  -> 5 rows
SELECT order_id, order_date FROM orders
WHERE order_date BETWEEN '2024-03-01' AND '2024-03-31';

-- safe: the start is included, the end is the first moment of the next month and is excluded  -> 6 rows
SELECT order_id, order_date FROM orders
WHERE order_date >= '2024-03-01' AND order_date < '2024-04-01';
```

| order_id | order_date |
|---|---|
| 6 | 2024-03-03 16:20:00 |
| 8 | 2024-03-10 08:50:00 |
| 9 | 2024-03-18 19:10:00 |
| 10 | 2024-03-22 13:25:00 |
| 11 | 2024-03-27 17:35:00 |
| 12 | 2024-03-31 15:30:00 |

**What to notice.** `BETWEEN '2024-03-01' AND '2024-04-01'` looks like a fix, but it also returns an order placed exactly at 2024-04-01 00:00:00, because BETWEEN includes its end. Use `>=` and `<` against the first moment of the next month.



### LIKE — pattern matching

Match text against a pattern: `%` = any run of characters, `_` = exactly one character. NOT LIKE negates.

_Names starting with 'A'_

```sql
SELECT name FROM customers WHERE name LIKE 'A%';
```

| name |
|---|
| Aarav |

_Names ending in 'a'_

```sql
SELECT name FROM customers WHERE name LIKE '%a';
```

| name |
|---|
| Diya |
| Meera |
| Sana |
| Priya |

**What to notice.** MySQL's LIKE ignores case by default, so `LIKE 'a%'` also returns Aarav. There is no ILIKE. For a case-sensitive match use `LIKE BINARY 'a%'` (it returns nothing here). **Postgres:** LIKE is case-sensitive, and ILIKE is the case-insensitive form.

_REGEXP — a regular expression instead of `%` and `_`_

```sql
SELECT name FROM customers WHERE name REGEXP '^[A-K]' ORDER BY name;
```

| name |
|---|
| Aarav |
| Diya |
| Karthik |

**What to notice.** `REGEXP` (also spelled `RLIKE`) matches anywhere in the text unless the pattern is anchored with `^` or `$`, and it ignores case like LIKE does. `REGEXP` cannot use an index to narrow the rows *(manual)*; a `LIKE 'abc%'` prefix can (section 9). **Postgres:** the operator is `~` (case-sensitive) or `~*`.



### DISTINCT — remove duplicates

DISTINCT drops duplicate rows, looking at ALL selected columns together (not just the first).

_Unique cities_

```sql
SELECT DISTINCT city FROM customers;
```

| city |
|---|
| Chennai |
| Bengaluru |
| NULL |
| Mumbai |

**What to notice.** SELECT DISTINCT a, b removes duplicate (a, b) PAIRS — not duplicates of a alone. NULL counts as one value, so it appears once. Without ORDER BY the row order is not guaranteed.

**Postgres:** `DISTINCT ON (col)` keeps the first row per group. MySQL has no `DISTINCT ON`: use `ROW_NUMBER()` and keep row 1 (section 5, top row per group).

```sql
-- Postgres only: the highest order per customer
SELECT DISTINCT ON (customer_id) customer_id, order_id, amount
FROM orders
ORDER BY customer_id, amount DESC NULLS LAST;
```



### ORDER BY / LIMIT / OFFSET — sort & cap

ORDER BY sorts (ASC = low→high is the default, DESC = high→low). LIMIT n caps rows; LIMIT n OFFSET m = skip m, take n (pagination).

```sql
SELECT order_id, amount
FROM orders
WHERE amount IS NOT NULL
ORDER BY amount DESC
LIMIT 3;
```

| order_id | amount |
|---|---|
| 10 | 9000.00 |
| 3 | 8000.00 |
| 8 | 7000.00 |

_Page 2: skip 3, take 3_

```sql
SELECT order_id, amount
FROM orders
WHERE amount IS NOT NULL
ORDER BY amount DESC
LIMIT 3 OFFSET 3;
```

| order_id | amount |
|---|---|
| 9 | 6000.00 |
| 1 | 5000.00 |
| 6 | 4500.00 |

_NULL sorts as the smallest value in MySQL_

```sql
SELECT order_id, amount FROM orders ORDER BY amount ASC LIMIT 3;
```

| order_id | amount |
|---|---|
| 11 | NULL |
| 4 | NULL |
| 7 | 1000.00 |

**What to notice.** Always pair LIMIT with ORDER BY, or 'top N' is undefined. In MySQL ASC puts NULLs first and DESC puts them last; to force NULLs last on ASC, sort by `amount IS NULL` first: `ORDER BY amount IS NULL, amount`. The order of the two NULL rows above is not guaranteed.

**Postgres:** the default is the opposite (ASC puts NULLs last, DESC puts them first) and it has `NULLS FIRST` / `NULLS LAST`; MySQL has neither keyword. MySQL also accepts `LIMIT 3, 3`, which means offset 3, count 3 and is easy to misread, so prefer `OFFSET`. (SQL Server uses TOP instead of LIMIT.)

_A custom sort order — FIELD()_

```sql
SELECT name, status
FROM (SELECT 'b' AS name, 'pending' AS status
      UNION ALL SELECT 'a', 'completed'
      UNION ALL SELECT 'c', 'cancelled') t
ORDER BY FIELD(status, 'pending', 'completed', 'cancelled');
```

| name | status |
|---|---|
| b | pending |
| a | completed |
| c | cancelled |

**What to notice.** `FIELD(x, v1, v2, ...)` returns the position of `x` in the list, so sorting by it sorts in the order you wrote. A value missing from the list gets 0 and sorts first. The portable form is `ORDER BY CASE status WHEN 'pending' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END`.



## 2. Aggregation and grouping

### Aggregates — COUNT SUM AVG MIN MAX

Collapse many rows into one summary. Aggregates SKIP NULLs.

```sql
SELECT COUNT(*) AS cnt, COUNT(amount) AS cnt_amt,
       SUM(amount) AS total, AVG(amount) AS avg_amt,
       MIN(amount) AS mn, MAX(amount) AS mx
FROM orders;
```

| cnt | cnt_amt | total | avg_amt | mn | mx |
|---|---|---|---|---|---|
| 12 | 10 | 49000.00 | 4900.000000 | 1000.00 | 9000.00 |

**What to notice.** COUNT(\*) = 12 (all rows) but COUNT(amount) = 10 (non-NULL only). AVG divides by 10, not 12 → 49000/10 = 4900. `COUNT(order_id)` also gives 12, because a primary key is never NULL.

_COUNT(DISTINCT) — unique values only_

```sql
SELECT COUNT(DISTINCT city) AS cities, COUNT(city) AS non_null_cities, COUNT(*) AS customers
FROM customers;
```

| cities | non_null_cities | customers |
|---|---|---|
| 3 | 6 | 8 |

**What to notice.** Three different counts on the same column: 3 distinct cities, 6 rows with a city, 8 rows. `COUNT(DISTINCT col)` skips NULL, like every aggregate. It also works inside a group: `COUNT(DISTINCT o.customer_id)` counts the customers behind a join (section 3, fan-out).



### GROUP BY — aggregate per group

Splits rows into piles and aggregates each pile — one row out per group. NULLs form their own single group.

```sql
SELECT status, COUNT(*) AS cnt, SUM(amount) AS total
FROM orders
GROUP BY status
ORDER BY status;
```

| status | cnt | total |
|---|---|---|
| cancelled | 2 | 1000.00 |
| completed | 8 | 40000.00 |
| pending | 2 | 8000.00 |

**What to notice.** The rule: every SELECT column must be in GROUP BY or inside an aggregate. MySQL enforces it (`sql_mode` `ONLY_FULL_GROUP_BY`, on by default). Selecting `name` while grouping by `city` fails:

```
ERROR 1055 (42000): Expression #2 of SELECT list is not in GROUP BY clause and contains
nonaggregated column 'practice.customers.name' which is not functionally dependent on
columns in GROUP BY clause; this is incompatible with sql_mode=only_full_group_by
```

The fix is to group by `name` too, or to aggregate it (next example). MySQL 8 does not sort the groups for you, so add `ORDER BY` whenever the order matters.

_List the members of each group — GROUP_CONCAT (MySQL's STRING_AGG)_

```sql
SELECT city, COUNT(*) AS customer_count,
       GROUP_CONCAT(name ORDER BY name SEPARATOR ', ') AS people
FROM customers
GROUP BY city
ORDER BY city;
```

| city | customer_count | people |
|---|---|---|
| NULL | 2 | Meera, Priya |
| Bengaluru | 2 | Diya, Sana |
| Chennai | 3 | Aarav, Rohan, Vikram |
| Mumbai | 1 | Karthik |

**What to notice.** Inside GROUP_CONCAT, `ORDER BY` sorts the names and `SEPARATOR` sets the glue; the default glue is a bare comma. `GROUP_CONCAT(name, ' ')` does not set a separator: it glues a space onto the end of every name. The result is cut at `group_concat_max_len` (1024 bytes by default). **Postgres:** `STRING_AGG(name, ', ' ORDER BY name)`.



### HAVING — filter the groups

WHERE filters rows BEFORE grouping; HAVING filters groups AFTER (and can use aggregates).

```sql
SELECT city, COUNT(*) AS cnt
FROM customers
GROUP BY city
HAVING COUNT(*) >= 2
ORDER BY city;
```

| city | cnt |
|---|---|
| NULL | 2 |
| Bengaluru | 2 |
| Chennai | 3 |

_Both together: WHERE picks the rows, HAVING picks the groups_

```sql
SELECT customer_id, COUNT(*) AS completed_count
FROM orders
WHERE status = 'completed'
GROUP BY customer_id
HAVING COUNT(*) >= 2;
```

| customer_id | completed_count |
|---|---|
| 1 | 2 |
| 2 | 3 |

_WRONG — an aggregate in WHERE_

```sql
SELECT customer_id, COUNT(*) AS completed_count
FROM orders
WHERE status = 'completed' AND COUNT(*) >= 2
GROUP BY customer_id;
-- ERROR 1111 (HY000): Invalid use of group function
```

**What to notice.** Pipeline order: WHERE → GROUP BY → HAVING. WHERE runs before the groups exist, so it cannot see `COUNT(*)`. It cannot see a SELECT alias either: `WHERE n >= 2` fails with `Unknown column 'n' in 'where clause'`. MySQL lets HAVING use a SELECT alias (`HAVING cnt >= 2`). **Postgres:** it does not, so repeat `COUNT(*) >= 2` there.



### CASE + conditional aggregation (pivot)

CASE WHEN … THEN … ELSE … END is SQL's if/else (section 1). Inside an aggregate it pivots rows → columns.

```sql
SELECT status,
       SUM(CASE WHEN amount > 4000 THEN 1 ELSE 0 END) AS big,
       SUM(CASE WHEN amount <= 4000 THEN 1 ELSE 0 END) AS small
FROM orders
GROUP BY status
ORDER BY status;
```

| status | big | small |
|---|---|---|
| cancelled | 0 | 1 |
| completed | 5 | 2 |
| pending | 1 | 1 |

_One row per customer, one column per status_

```sql
SELECT customer_id,
       COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed,
       COUNT(CASE WHEN status = 'pending'   THEN 1 END) AS pending,
       COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled
FROM orders
GROUP BY customer_id
ORDER BY customer_id;
```

| customer_id | completed | pending | cancelled |
|---|---|---|---|
| 1 | 2 | 0 | 0 |
| 2 | 3 | 0 | 0 |
| 3 | 1 | 1 | 0 |
| 4 | 0 | 0 | 1 |
| 5 | 1 | 1 | 0 |
| 6 | 1 | 0 | 0 |
| 7 | 0 | 0 | 1 |

**What to notice.** Three equal ways to count a category: `SUM(CASE WHEN cond THEN 1 ELSE 0 END)` (works everywhere), `COUNT(CASE WHEN cond THEN 1 END)` (no ELSE, so a miss is NULL and COUNT skips it), and MySQL's shortcut `SUM(cond)`, because a true condition is 1 and a false one is 0. **Postgres:** `COUNT(*) FILTER (WHERE cond)`, which MySQL does not have. In the first table, orders 4 and 11 (NULL amount) are in neither column, so big + small adds up to 10, not 12.



### GROUP BY extensions — WITH ROLLUP

Adds subtotal and grand-total rows to a GROUP BY. With two columns, `GROUP BY a, b WITH ROLLUP` gives the totals for (a, b), then for (a), then the grand total.

```sql
SELECT status, COUNT(*) AS cnt, GROUPING(status) AS is_total
FROM orders
GROUP BY status WITH ROLLUP;
```

| status | cnt | is_total |
|---|---|---|
| cancelled | 2 | 0 |
| completed | 8 | 0 |
| pending | 2 | 0 |
| NULL | 12 | 1 |

**What to notice.** The extra row with NULL in the grouped column is the grand total. `GROUPING(col)` is 1 on a total row and 0 on a real group, so you can tell a total's NULL from a NULL in the data. MySQL has no CUBE and no GROUPING SETS: both fail on 8.4 (errors 3889 and 1064). **Postgres:** `GROUP BY ROLLUP(status)`, plus `CUBE` and `GROUPING SETS` to pick exactly which groupings you want.



## 3. Joins

### JOIN (INNER) — combine two tables

Match rows across tables on a shared column (ON = the match rule). INNER JOIN keeps only rows matched in BOTH tables. Use table aliases.

```sql
SELECT o.order_id, c.name, o.status
FROM orders o
JOIN customers c ON o.customer_id = c.customer_id
ORDER BY o.order_id;
```

| order_id | name | status |
|---|---|---|
| 1 | Aarav | completed |
| 2 | Aarav | completed |
| 3 | Diya | completed |
| 4 | Diya | completed |
| 5 | Rohan | pending |
| 6 | Rohan | completed |
| 7 | Vikram | cancelled |
| 8 | Karthik | completed |
| 9 | Karthik | pending |
| 10 | Sana | completed |
| 11 | Meera | cancelled |
| 12 | Diya | completed |

**What to notice.** Priya has no orders, so she is not in the result. When the two columns have the same name you can write `JOIN customers USING (customer_id)` instead of the ON; the column then appears once, and you do not prefix it.



### LEFT JOIN — keep unmatched left rows

Keeps EVERY left-table row; the right side is NULL where there's no match. (a LEFT JOIN b == b RIGHT JOIN a.)

```sql
SELECT c.name, o.order_id
FROM customers c
LEFT JOIN orders o ON c.customer_id = o.customer_id
WHERE c.name IN ('Aarav','Priya')
ORDER BY c.name, o.order_id;
```

| name | order_id |
|---|---|
| Aarav | 1 |
| Aarav | 2 |
| Priya | NULL |

_Counting including zeros_

```sql
SELECT c.name,
       COUNT(o.order_id) AS order_count,
       COUNT(*)          AS wrong_count
FROM customers c
LEFT JOIN orders o ON c.customer_id = o.customer_id
GROUP BY c.customer_id, c.name
ORDER BY c.customer_id;
```

| name | order_count | wrong_count |
|---|---|---|
| Aarav | 2 | 2 |
| Diya | 3 | 3 |
| Rohan | 2 | 2 |
| Meera | 1 | 1 |
| Karthik | 2 | 2 |
| Sana | 1 | 1 |
| Vikram | 1 | 1 |
| Priya | 0 | 1 |

**What to notice.** To count including zeros use `COUNT(o.order_id)`, NOT `COUNT(*)`: Priya's single row (all NULL on the orders side) counts as 1 for `COUNT(*)`.

_Customers with no orders — a LEFT JOIN plus IS NULL (anti-join)_

```sql
SELECT c.name
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.order_id IS NULL;
```

| name |
|---|
| Priya |

**What to notice.** Here a WHERE on the right table is on purpose: you keep exactly the rows that found no match. Test a column that can never be NULL in the right table (its primary key). `NOT EXISTS` (section 4) says the same thing and reads closer to the question.



### ON vs WHERE in a LEFT JOIN (classic trap)

A filter on the RIGHT table: in ON it preserves unmatched left rows; in WHERE it destroys them (turns LEFT into INNER, because NULL = 'completed' is not true).

_Correct: condition in ON → every customer kept_

```sql
SELECT c.name, COUNT(o.order_id) AS completed
FROM customers c
LEFT JOIN orders o
  ON o.customer_id = c.customer_id AND o.status = 'completed'
GROUP BY c.customer_id, c.name
ORDER BY c.customer_id;
```

| name | completed |
|---|---|
| Aarav | 2 |
| Diya | 3 |
| Rohan | 1 |
| Meera | 0 |
| Karthik | 1 |
| Sana | 1 |
| Vikram | 0 |
| Priya | 0 |

_WRONG: the same condition in WHERE → 3 customers vanish_

```sql
SELECT c.name, COUNT(o.order_id) AS completed
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'completed'
GROUP BY c.customer_id, c.name
ORDER BY c.customer_id;
```

| name | completed |
|---|---|
| Aarav | 2 |
| Diya | 3 |
| Rohan | 1 |
| Karthik | 1 |
| Sana | 1 |

**What to notice.** Right-table filter → put it in ON (keeps unmatched). Left-table filter → WHERE is fine. Meera and Vikram are not missing orders: their orders are cancelled. The WHERE runs after the join and deletes those rows, and Priya's all-NULL row goes with them.



### The fan-out trap — one-to-many joins multiply rows

Joining a table to a many-side table repeats the one-side row once per match. A SUM over the one-side column then counts it several times.

```sql
-- WRONG: an order with 3 items is added 3 times
SELECT COUNT(*) AS joined_rows, COUNT(DISTINCT o.order_id) AS distinct_orders,
       SUM(o.amount) AS inflated_total
FROM orders o
JOIN order_items i ON i.order_id = o.order_id;
```

| joined_rows | distinct_orders | inflated_total |
|---|---|---|
| 17 | 9 | 87500.00 |

```sql
-- RIGHT: do not join, just ask "does this order have an item?"
SELECT SUM(o.amount) AS total_amount
FROM orders o
WHERE EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.order_id);
```

| total_amount |
|---|
| 48000.00 |

**What to notice.** 17 joined rows come from only 9 orders. Compare the joined row count with the one-side row count whenever a total looks too big. `SUM(DISTINCT o.amount)` gives 48000 here only by coincidence, because no two of these orders share an amount; with equal amounts it would silently drop one. Use `EXISTS` / `IN`, or total the many-side per order in a subquery before you join.



### More JOIN types — SELF / CROSS / FULL / RIGHT

SELF JOIN = a table joined to itself (compare rows within one table, or follow a parent link). CROSS JOIN = every combination (Cartesian, N×M rows). FULL OUTER JOIN = all rows from both sides, NULLs where unmatched. RIGHT JOIN = mirror of LEFT (keep all right rows).

_SELF JOIN — pairs of customers in the same city (Chennai)_

```sql
SELECT a.name AS c1, b.name AS c2
FROM customers a
JOIN customers b
  ON a.city = b.city AND a.name < b.name
WHERE a.city = 'Chennai'
ORDER BY c1, c2;
```

| c1 | c2 |
|---|---|
| Aarav | Rohan |
| Aarav | Vikram |
| Rohan | Vikram |

_SELF JOIN — each employee and their manager (LEFT keeps the top boss)_

```sql
SELECT e.name AS employee, m.name AS manager
FROM employees e
LEFT JOIN employees m ON e.manager_id = m.emp_id
ORDER BY e.emp_id;
```

| employee | manager |
|---|---|
| Asha | NULL |
| Bala | Asha |
| Charu | Asha |
| Dev | Bala |
| Esha | Bala |
| Farhan | Charu |
| Gita | Dev |
| Hari | Dev |
| Isha | Esha |
| Jai | Farhan |

_CROSS JOIN — every customer with every product_

```sql
SELECT COUNT(*) AS customers_x_products
FROM customers CROSS JOIN products;
```

| customers_x_products |
|---|
| 48 |

_FULL OUTER JOIN — not in MySQL_

```sql
-- MySQL: ERROR 1064 (42000) You have an error in your SQL syntax ... near 'FULL OUTER JOIN'
SELECT c.name, o.order_id
FROM customers c
FULL OUTER JOIN orders o ON c.customer_id = o.customer_id;

-- MySQL: LEFT JOIN UNION RIGHT JOIN gives the same rows
SELECT c.name, o.order_id
FROM customers c LEFT JOIN orders o ON c.customer_id = o.customer_id
UNION
SELECT c.name, o.order_id
FROM customers c RIGHT JOIN orders o ON c.customer_id = o.customer_id
ORDER BY order_id, name;
```

| name | order_id |
|---|---|
| Priya | NULL |
| Aarav | 1 |
| Aarav | 2 |
| Diya | 3 |
| Diya | 4 |
| Rohan | 5 |
| Rohan | 6 |
| Vikram | 7 |
| Karthik | 8 |
| Karthik | 9 |
| Sana | 10 |
| Meera | 11 |
| Diya | 12 |

**What to notice.** CROSS JOIN has no ON: 8 customers × 6 products = 48 rows. In this data the FULL OUTER result is the 12 orders plus Priya, because every order has a customer (a foreign key guarantees it). A RIGHT JOIN here returns the 12 orders. Prefer LEFT JOIN over RIGHT for readability (just flip the table order). **Postgres:** `FULL OUTER JOIN` works directly.



## 4. Subqueries, CTEs and set operations

### Subqueries — a query inside a query

A list subquery feeds IN (...); a scalar subquery returns one value you compare against. Mindset: 'what smaller value/list do I need first?' → write it, wrap in ( ), plug in.

_List subquery with IN_

```sql
SELECT name FROM customers
WHERE customer_id IN (
    SELECT customer_id FROM orders WHERE status = 'cancelled'
);
```

| name |
|---|
| Vikram |
| Meera |

_Scalar subquery — above-average orders_

```sql
SELECT order_id, amount FROM orders
WHERE amount > (SELECT AVG(amount) FROM orders);   -- the average is 4900
```

| order_id | amount |
|---|---|
| 1 | 5000.00 |
| 3 | 8000.00 |
| 8 | 7000.00 |
| 9 | 6000.00 |
| 10 | 9000.00 |

**What to notice.** The scalar subquery runs once and gives one number (4900). AVG skips the NULL amounts, so it divides by 10, not 12. Without an ORDER BY the row order is not guaranteed.



### EXISTS / NOT EXISTS — correlated checks

A correlated subquery references the outer row, so it is evaluated for each outer row. 'Has at least one …' → EXISTS. 'Never / none / no …' → NOT EXISTS (NULL-safe).

_Has at least one pending order_

```sql
SELECT c.name FROM customers c
WHERE EXISTS (
    SELECT 1 FROM orders o
    WHERE o.customer_id = c.customer_id AND o.status = 'pending'
);
```

| name |
|---|
| Rohan |
| Karthik |

_Has NO completed order (the safe 'never')_

```sql
SELECT c.name FROM customers c
WHERE NOT EXISTS (
    SELECT 1 FROM orders o
    WHERE o.customer_id = c.customer_id AND o.status = 'completed'
);
```

| name |
|---|
| Meera |
| Vikram |
| Priya |

**What to notice.** For 'at least one', a plain JOIN returns one row per match. Give Rohan a second pending order and `customers JOIN orders ON ... AND status = 'pending'` lists Rohan twice (tested inside a rolled-back transaction), while EXISTS lists him once, because it stops at the first match. With a join you would need `SELECT DISTINCT`.

_The NOT IN trap — cities where nobody has a cancelled order_

```sql
-- WRONG: returns 0 rows. The inner list is ('Chennai', NULL), and x NOT IN (..., NULL) is never true.
SELECT name FROM customers
WHERE city NOT IN (
    SELECT c2.city FROM customers c2
    JOIN orders o ON o.customer_id = c2.customer_id
    WHERE o.status = 'cancelled'
);

-- RIGHT: NOT EXISTS (customers with no city are left out on purpose)
SELECT c.name FROM customers c
WHERE c.city IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM customers c2
    JOIN orders o ON o.customer_id = c2.customer_id
    WHERE o.status = 'cancelled' AND c2.city = c.city
);
```

| name |
|---|
| Diya |
| Karthik |
| Sana |

**What to notice.** NOT IN is DANGEROUS if the subquery can return NULL: `x NOT IN (a, NULL)` means `x <> a AND x <> NULL`, which is never true, so the query silently returns zero rows. Prefer NOT EXISTS for anti-joins, or keep the NULLs out of the list (`AND c2.city IS NOT NULL` inside the subquery gives the same 3 rows). Flipping NOT IN into `IN (... status <> 'cancelled')` is not the same question: it asks where somebody has a non-cancelled order.



### ANY / ALL — compare to a subquery set

Compare one value against a whole set from a subquery. x &gt; ALL(set) = greater than every element; x &gt; ANY(set) = greater than at least one. `= ANY(set)` is exactly the same as IN(set).

```sql
-- orders bigger than EVERY pending order (the pending amounts are 2000 and 6000):
SELECT order_id, amount FROM orders
WHERE amount > ALL (
    SELECT amount FROM orders WHERE status = 'pending'
);
```

| order_id | amount |
|---|---|
| 3 | 8000.00 |
| 8 | 7000.00 |
| 10 | 9000.00 |

**What to notice.** `> ALL(set)` means 'bigger than the max' (here 6000). `> ANY(set)` means 'bigger than the min' (here 2000), so the same query with ANY returns 8 rows: orders 1, 2, 3, 6, 8, 9, 10 and 12. NULL amounts never qualify.



### Set operations — UNION / INTERSECT / EXCEPT

Stack the results of two SELECTs that have the same column count and compatible types. UNION removes duplicates; UNION ALL keeps every row (faster). INTERSECT = rows in both. EXCEPT = rows in the first but not the second.

_UNION — in Mumbai OR name starts with 'P'_

```sql
SELECT name FROM customers WHERE city = 'Mumbai'
UNION
SELECT name FROM customers WHERE name LIKE 'P%';
```

| name |
|---|
| Karthik |
| Priya |

_EXCEPT — names ending 'a' that are NOT in Bengaluru_

```sql
SELECT name FROM customers WHERE name LIKE '%a'
EXCEPT
SELECT name FROM customers WHERE city = 'Bengaluru';
```

| name |
|---|
| Meera |
| Priya |

_INTERSECT — names ending 'a' that also have no city_

```sql
SELECT name FROM customers WHERE name LIKE '%a'
INTERSECT
SELECT name FROM customers WHERE city IS NULL;
```

| name |
|---|
| Meera |
| Priya |

**What to notice.** UNION against UNION ALL on the 12 order statuses stacked on themselves: UNION returns 3 rows (the distinct statuses), UNION ALL returns 24. Reach for UNION ALL unless you actually need de-duplication, because UNION does extra work to remove the duplicates. MySQL has INTERSECT and EXCEPT only from 8.0.31; before that you wrote a join or NOT EXISTS.



### CTEs — WITH (name your subproblems)

Compute a result, name it, and use it like a table. Reads top-to-bottom like steps. You can stack: WITH a AS (...), b AS (...) where b uses a.

```sql
WITH customer_totals AS (
    SELECT customer_id, SUM(amount) AS total
    FROM orders
    WHERE status = 'completed'
    GROUP BY customer_id
)
SELECT c.name, ct.total
FROM customer_totals ct
JOIN customers c ON c.customer_id = ct.customer_id
WHERE ct.total > 8000;
```

| name | total |
|---|---|
| Diya | 11500.00 |
| Sana | 9000.00 |

**What to notice.** In MySQL 8 a non-recursive CTE is planned like a subquery in FROM: `EXPLAIN` showed the same plan for this CTE and for the same query written as an inline subquery (a `DERIVED` table for the grouped orders). So a CTE is not slower; use it for readability. The same answer also comes from one join with GROUP BY and HAVING (`HAVING SUM(o.amount) > 8000`); group by `customer_id` and `name`, not by `name` alone, or two customers with the same name merge. **Postgres:** before version 12 a CTE was always computed on its own first, which could be slower than the same subquery; from 12 it is inlined unless it is used more than once.



### Recursive CTE — WITH RECURSIVE

Build a result iteratively: an anchor query UNION ALL a recursive query that refers back to the CTE, stopping when it produces no more rows. Used for number/date series and hierarchies (org charts, category trees, graph paths).

_Generate 1..5_

```sql
WITH RECURSIVE nums(n) AS (
    SELECT 1                    -- anchor
    UNION ALL
    SELECT n + 1 FROM nums      -- recursive step
    WHERE n < 5                 -- stop condition
)
SELECT n FROM nums;
```

| n |
|---|
| 1 |
| 2 |
| 3 |
| 4 |
| 5 |

_Walk the manager tree — each employee's level_

```sql
WITH RECURSIVE org AS (
    SELECT emp_id, name, manager_id, 1 AS level           -- anchor: the top of the tree
    FROM employees WHERE manager_id IS NULL
    UNION ALL
    SELECT e.emp_id, e.name, e.manager_id, o.level + 1    -- step: the people reporting to the last round
    FROM employees e
    JOIN org o ON e.manager_id = o.emp_id
)
SELECT name, level FROM org ORDER BY level, name;
```

| name | level |
|---|---|
| Asha | 1 |
| Bala | 2 |
| Charu | 2 |
| Dev | 3 |
| Esha | 3 |
| Farhan | 3 |
| Gita | 4 |
| Hari | 4 |
| Isha | 4 |
| Jai | 4 |

**What to notice.** You MUST have a stop condition or it loops. MySQL aborts a runaway query after 1000 rounds: `ERROR 3636 (HY000): Recursive query aborted after 1001 iterations`. Raise the limit with `SET SESSION cte_max_recursion_depth = ...`. Shape: anchor, UNION ALL, recursive step with a WHERE that eventually fails. In the tree the stop is built in: a person with nobody below them makes the join return no rows.



## 5. Window functions

### Window functions — OVER (summary without collapsing)

Compute across related rows but KEEP every row. Think of `OVER (...)` as a window each row looks through: for every row, the database picks the rows that window shows, runs the function over only those, and writes the answer into a new column. GROUP BY destroys detail; OVER keeps it and attaches the summary.

```sql
SELECT order_id, customer_id, amount,
       SUM(amount) OVER ()                                           AS all_rows,
       SUM(amount) OVER (PARTITION BY customer_id)                   AS per_customer,
       SUM(amount) OVER (PARTITION BY customer_id ORDER BY order_id) AS running_per_customer
FROM orders
WHERE customer_id IN (1, 2)
ORDER BY order_id;
```

| order_id | customer_id | amount | all_rows | per_customer | running_per_customer |
|---|---|---|---|---|---|
| 1 | 1 | 5000.00 | 19500.00 | 8000.00 | 5000.00 |
| 2 | 1 | 3000.00 | 19500.00 | 8000.00 | 8000.00 |
| 3 | 2 | 8000.00 | 19500.00 | 11500.00 | 8000.00 |
| 4 | 2 | NULL | 19500.00 | 11500.00 | 8000.00 |
| 12 | 2 | 3500.00 | 19500.00 | 11500.00 | 11500.00 |

| Written as | The window of each row is | Result |
|---|---|---|
| `OVER ()` | all the rows | the same number on every row |
| `OVER (PARTITION BY customer_id)` | the rows with the same `customer_id` | one number per customer |
| `OVER (PARTITION BY customer_id ORDER BY order_id)` | the same customer's rows, from the first up to this row | a running total per customer |

**What to notice.** `GROUP BY customer_id` on the same rows would return only two rows (8000.00 and 11500.00) and lose the order detail. `PARTITION BY` is the window's own `GROUP BY`; the `ORDER BY` inside `OVER` sorts the window and, for an aggregate, turns it into a running total. The NULL amount adds nothing, so order 4 repeats 8000.00.



### ROW_NUMBER / RANK / DENSE_RANK

Number rows within a window; the window gets its OWN ORDER BY inside OVER(...). Top-per-group = rank in a CTE, then filter (you can't filter `rn` in the same query).

_Largest order per customer_

```sql
WITH ranked AS (
    SELECT customer_id, order_id, amount,
           ROW_NUMBER() OVER (
               PARTITION BY customer_id
               ORDER BY amount DESC
           ) AS rn
    FROM orders
)
SELECT customer_id, order_id, amount
FROM ranked
WHERE rn = 1
ORDER BY customer_id;
```

| customer_id | order_id | amount |
|---|---|---|
| 1 | 1 | 5000.00 |
| 2 | 3 | 8000.00 |
| 3 | 6 | 4500.00 |
| 4 | 11 | NULL |
| 5 | 8 | 7000.00 |
| 6 | 10 | 9000.00 |
| 7 | 7 | 1000.00 |

_Top 2 per customer: change `rn = 1` to `rn <= 2` (shown for customers 2 and 3)_

| customer_id | order_id | amount | rn |
|---|---|---|---|
| 2 | 3 | 8000.00 | 1 |
| 2 | 12 | 3500.00 | 2 |
| 3 | 6 | 4500.00 | 1 |
| 3 | 5 | 2000.00 | 2 |

_Ties — the only difference between the three_

```sql
SELECT name, salary,
       ROW_NUMBER() OVER (ORDER BY salary) AS rn,
       RANK()       OVER (ORDER BY salary) AS rnk,
       DENSE_RANK() OVER (ORDER BY salary) AS drnk
FROM employees
ORDER BY salary, name;
```

| name | salary | rn | rnk | drnk |
|---|---|---|---|---|
| Jai | 70000 | 1 | 1 | 1 |
| Gita | 80000 | 2 | 2 | 2 |
| Hari | 80000 | 3 | 2 | 2 |
| Farhan | 90000 | 4 | 4 | 3 |
| Isha | 95000 | 5 | 5 | 4 |
| Dev | 120000 | 6 | 6 | 5 |
| Esha | 125000 | 7 | 7 | 6 |
| Charu | 180000 | 8 | 8 | 7 |
| Bala | 200000 | 9 | 9 | 8 |
| Asha | 300000 | 10 | 10 | 9 |

**What to notice.** Gita and Hari tie. ROW_NUMBER splits the tie (2, 3), RANK gives both 2 and then skips to 4, DENSE_RANK gives both 2 and carries on with 3. MySQL treats NULL as the smallest value, so `ORDER BY amount DESC` puts NULLs last and the largest real amount gets number 1 (customer 4 is reported with NULL only because that is their only order). **Postgres:** the opposite default (`DESC` puts NULLs first), so a NULL amount would grab number 1 unless you write `ORDER BY amount DESC NULLS LAST`. An outer filter cannot undo a bad ordering inside the window.

Window functions are not allowed in WHERE: `WHERE ROW_NUMBER() OVER (ORDER BY order_id) = 1` fails with `ERROR 3593 (HY000): You cannot use the window function 'row_number' in this context`. Compute it in a CTE or subquery and filter outside.



### Nth-highest (the #1 interview question)

Compute DENSE_RANK, then FILTER on the rank. Golden rule: if you compute a rank, you filter on it (WHERE rnk = N) — never bolt on LIMIT/OFFSET (LIMIT can't return ties).

_Second-highest amount_

```sql
WITH ranked AS (
    SELECT amount, DENSE_RANK() OVER (ORDER BY amount DESC) AS d
    FROM orders WHERE amount IS NOT NULL
)
SELECT DISTINCT amount FROM ranked WHERE d = 2;
```

| amount |
|---|
| 8000.00 |

_Third-lowest salary — Farhan, because Gita and Hari tie for 2nd and count as one rank_

```sql
WITH ranked AS (
    SELECT name, salary, DENSE_RANK() OVER (ORDER BY salary) AS d
    FROM employees
)
SELECT name, salary FROM ranked WHERE d = 3;
```

| name | salary |
|---|---|
| Farhan | 90000 |

**What to notice.** DENSE_RANK generalizes to any N and to per-group (add PARTITION BY). `ROW_NUMBER` would return Hari as the 3rd row, and `RANK` has no row with rank 3 at all. For one distinct value only: `SELECT DISTINCT amount ... ORDER BY amount DESC LIMIT 1 OFFSET 1` also gives 8000.00, but it returns a single row and cannot return the people who tie.



### LAG / LEAD — previous / next row

Window functions that read a value from an earlier (LAG) or later (LEAD) row in the ordered window — perfect for row-to-row differences (change vs previous day, gaps, consecutive detection).

```sql
SELECT day, revenue,
       LAG(revenue)  OVER (ORDER BY day) AS prev,
       LEAD(revenue) OVER (ORDER BY day) AS next_day,
       revenue - LAG(revenue) OVER (ORDER BY day) AS change_from_prev
FROM daily_sales
ORDER BY day;
```

| day | revenue | prev | next_day | change_from_prev |
|---|---|---|---|---|
| 2024-03-01 | 100 | NULL | 150 | NULL |
| 2024-03-02 | 150 | 100 | 120 | 50 |
| 2024-03-03 | 120 | 150 | 120 | -30 |
| 2024-03-04 | 120 | 120 | 200 | 0 |
| 2024-03-05 | 200 | 120 | 180 | 80 |
| 2024-03-06 | 180 | 200 | 90 | -20 |
| 2024-03-07 | 90 | 180 | 160 | -90 |
| 2024-03-08 | 160 | 90 | 210 | 70 |
| 2024-03-09 | 210 | 160 | 170 | 50 |
| 2024-03-10 | 170 | 210 | NULL | -40 |

**What to notice.** The edges are NULL by default (no previous row on the first day, no next row on the last). `LAG(revenue, 1, 0)` takes an offset and a default, so the first day shows 0 instead of NULL. Add `PARTITION BY` to restart per group. `LAG` hands you one earlier row's raw value, never an accumulated one, so it cannot make a running total or balance (see the next sections).



### Running totals & moving windows (frames)

Add ORDER BY inside OVER to get a cumulative aggregate. The frame `ROWS BETWEEN … CURRENT ROW` controls which rows are included — running total vs moving average.

```sql
SELECT day, revenue,
       SUM(revenue) OVER (ORDER BY day) AS running_total,
       AVG(revenue) OVER (ORDER BY day
            ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS moving_avg3
FROM daily_sales
ORDER BY day;
```

| day | revenue | running_total | moving_avg3 |
|---|---|---|---|
| 2024-03-01 | 100 | 100 | 100.0000 |
| 2024-03-02 | 150 | 250 | 125.0000 |
| 2024-03-03 | 120 | 370 | 123.3333 |
| 2024-03-04 | 120 | 490 | 130.0000 |
| 2024-03-05 | 200 | 690 | 146.6667 |
| 2024-03-06 | 180 | 870 | 166.6667 |
| 2024-03-07 | 90 | 960 | 156.6667 |
| 2024-03-08 | 160 | 1120 | 143.3333 |
| 2024-03-09 | 210 | 1330 | 153.3333 |
| 2024-03-10 | 170 | 1500 | 180.0000 |

**What to notice.** `OVER (ORDER BY x)` alone = running total. `ROWS BETWEEN 2 PRECEDING AND CURRENT ROW` = a 3-row moving window (the first rows average fewer rows). Related: `FIRST_VALUE` / `LAST_VALUE`, and `NTILE(n)` for buckets: on this table `FIRST_VALUE(day) OVER (ORDER BY revenue DESC)` is 2024-03-09 on every row, and `NTILE(2) OVER (ORDER BY revenue DESC)` gives 1 to the five biggest days and 2 to the rest.

> [!WARNING]
> **Ties and the default frame.** With `ORDER BY` and no frame, the window runs up to the current row's last tie (frame `RANGE`), so tied rows share one running total. Days 3 and 4 both earn 120, and ordering by revenue gives both a running total of 430, while `ROWS UNBOUNDED PRECEDING` gives 310 and then 430. Write `ROWS` when you mean "row by row".


### Running balance per account (and why LAG cannot do it)

A balance is "everything up to this row", so it is `SUM() OVER` with `PARTITION BY` to restart for each account and an `ORDER BY` that ends in a unique column, so rows on the same date always come in the same order. `LAG` cannot build it: it reads one earlier row's value, never a total, and a window function cannot read its own result.

```sql
WITH transactions (id, account_id, txn_date, amount) AS (
    VALUES ROW(1, 10, '2024-01-01',  500),
           ROW(2, 10, '2024-01-05', -200),
           ROW(3, 20, '2024-01-02',  300),
           ROW(4, 10, '2024-01-05',  150),
           ROW(5, 20, '2024-01-09', -100)
)
SELECT account_id, id, txn_date, amount,
       SUM(amount) OVER (PARTITION BY account_id ORDER BY txn_date, id) AS balance,
       amount + LAG(amount) OVER (ORDER BY account_id, txn_date, id)    AS wrong_with_lag
FROM transactions
ORDER BY account_id, txn_date, id;
```

| account_id | id | txn_date | amount | balance | wrong_with_lag |
|---|---|---|---|---|---|
| 10 | 1 | 2024-01-01 | 500 | 500 | NULL |
| 10 | 2 | 2024-01-05 | -200 | 300 | 300 |
| 10 | 4 | 2024-01-05 | 150 | 450 | -50 |
| 20 | 3 | 2024-01-02 | 300 | 300 | 450 |
| 20 | 5 | 2024-01-09 | -100 | 200 | 200 |

**What to notice.** `balance` starts again at 300 for account 20, and the two rows of account 10 on 2024-01-05 are added in id order (300, then 450). `wrong_with_lag` only adds the previous row's amount (id 4 gives 150 + -200 = -50), and with no `PARTITION BY` it even adds account 10's last amount to account 20's first row (450). A negative amount is a withdrawal, so a plain `SUM` already handles it. If a question forbids `SUM() OVER`, the only other way to carry a balance forward is a recursive CTE: number each account's rows with `ROW_NUMBER()`, start at `rn = 1` with its amount, and join each row to the one with `rn + 1` adding its amount to the previous balance.



### NTILE, FIRST_VALUE, LAST_VALUE, NTH_VALUE and named windows

More window functions over the same ordered window. `WINDOW w AS (...)` names a window once so several functions can reuse it with `OVER w`.

```sql
SELECT day, revenue,
       NTILE(3) OVER w AS bucket,
       FIRST_VALUE(day) OVER w AS best_day,
       LAST_VALUE(day) OVER w AS last_default_frame,
       LAST_VALUE(day) OVER (w ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS worst_day,
       NTH_VALUE(day, 2) OVER (w ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS second_best_day
FROM daily_sales
WINDOW w AS (ORDER BY revenue DESC, day)
ORDER BY revenue DESC, day
LIMIT 5;
```

| day | revenue | bucket | best_day | last_default_frame | worst_day | second_best_day |
|---|---|---|---|---|---|---|
| 2024-03-09 | 210 | 1 | 2024-03-09 | 2024-03-09 | 2024-03-07 | 2024-03-05 |
| 2024-03-05 | 200 | 1 | 2024-03-09 | 2024-03-05 | 2024-03-07 | 2024-03-05 |
| 2024-03-06 | 180 | 1 | 2024-03-09 | 2024-03-06 | 2024-03-07 | 2024-03-05 |
| 2024-03-10 | 170 | 1 | 2024-03-09 | 2024-03-10 | 2024-03-07 | 2024-03-05 |
| 2024-03-08 | 160 | 2 | 2024-03-09 | 2024-03-08 | 2024-03-07 | 2024-03-05 |

**What to notice.** `NTILE(3)` splits the 10 rows into buckets of 4, 3 and 3 rows: the first buckets take the extra rows. `LAST_VALUE` with the default frame stops at the current row, so `last_default_frame` just repeats each row's own day. To get the real last row, widen the frame to `UNBOUNDED FOLLOWING` (`worst_day`). `NTH_VALUE` needs the same wide frame. The window orders by `revenue DESC, day`, so rows that tie on revenue always land in the same bucket.

_PERCENT_RANK and CUME_DIST — where a row sits in the whole set_

```sql
SELECT day, revenue,
       ROUND(PERCENT_RANK() OVER (ORDER BY revenue), 3) AS pct_rank,
       ROUND(CUME_DIST()    OVER (ORDER BY revenue), 3) AS cume
FROM daily_sales
ORDER BY revenue, day;
```

| day | revenue | pct_rank | cume |
|---|---|---|---|
| 2024-03-07 | 90 | 0 | 0.1 |
| 2024-03-01 | 100 | 0.111 | 0.2 |
| 2024-03-03 | 120 | 0.222 | 0.4 |
| 2024-03-04 | 120 | 0.222 | 0.4 |
| 2024-03-02 | 150 | 0.444 | 0.5 |
| 2024-03-08 | 160 | 0.556 | 0.6 |
| 2024-03-10 | 170 | 0.667 | 0.7 |
| 2024-03-06 | 180 | 0.778 | 0.8 |
| 2024-03-05 | 200 | 0.889 | 0.9 |
| 2024-03-09 | 210 | 1 | 1 |

**What to notice.** `PERCENT_RANK` is (rank - 1) / (rows - 1), so the smallest row is 0 and the largest is 1. `CUME_DIST` is the share of rows at or below the current one, so it never reaches 0. The two tied days (120) get the same value in both columns.



## 6. Functions and types

### String functions

Join, slice and reshape text. `CONCAT` joins; `||` does not (see the trap below).

```sql
SELECT CONCAT('a', 'b')            AS concat_fn,
       CONCAT('x', 1, 'y')         AS mixed,
       CONCAT('a', NULL, 'b')      AS concat_null,
       CONCAT_WS('-', 'a', NULL, 'c') AS concat_ws,
       UPPER('hi')                 AS upper_fn,
       LOWER('HI')                 AS lower_fn,
       LENGTH('héllo')             AS bytes,
       CHAR_LENGTH('héllo')        AS chars;
```

| concat_fn | mixed | concat_null | concat_ws | upper_fn | lower_fn | bytes | chars |
|---|---|---|---|---|---|---|---|
| ab | x1y | NULL | a-c | HI | hi | 6 | 5 |

```sql
SELECT SUBSTRING('abcdef', 2, 3)  AS sub,
       LEFT('hello', 2)           AS left2,
       RIGHT('hello', 2)          AS right2,
       TRIM('  x  ')              AS trimmed,
       REPLACE('a-b-c', '-', '_') AS repl,
       LOCATE('c', 'abc')         AS pos,
       LPAD('7', 3, '0')          AS padded,
       REVERSE('abc')             AS rev,
       REPEAT('ab', 3)            AS rep;
```

| sub | left2 | right2 | trimmed | repl | pos | padded | rev | rep |
|---|---|---|---|---|---|---|---|---|
| bcd | he | lo | x | a_b_c | 3 | 007 | cba | ababab |

_Splitting on a delimiter — SUBSTRING_INDEX (MySQL has no SPLIT_PART)_

```sql
SELECT SUBSTRING_INDEX('a,b,c', ',', 2)  AS first_two,
       SUBSTRING_INDEX('a,b,c', ',', -1) AS last_one,
       SUBSTRING_INDEX(SUBSTRING_INDEX('a,b,c', ',', 2), ',', -1) AS part2;
```

| first_two | last_one | part2 |
|---|---|---|
| a,b | c | b |

_FORMAT — thousands separators (returns text)_

```sql
SELECT FORMAT(1234567.891, 2) AS formatted;
```

| formatted |
|---|
| 1,234,567.89 |

**What to notice.** `CONCAT` returns NULL if any argument is NULL; `CONCAT_WS(sep, ...)` skips NULL arguments and puts the separator only between the values that remain. `LENGTH` counts bytes and `CHAR_LENGTH` counts characters: the accented `é` takes two bytes in utf8mb4, so the two differ. `SUBSTRING_INDEX(s, d, n)` returns everything before the n-th delimiter (a negative n counts from the right); nesting two calls picks the middle piece. **Postgres:** `SPLIT_PART(s, ',', 2)` and `STRING_AGG`.

> [!WARNING]
> **`||` is not concatenation in MySQL.** It is a synonym for `OR`. `SELECT 'a' || 'b'` returns `0`, not `ab`:
>
> ```sql
> SELECT 'a' || 'b' AS wrong_concat;   -- 0, with 3 warnings
> ```
>
> The warnings are the deprecation of `||` as `OR`, then `Truncated incorrect DOUBLE value: 'a'` and the same for `'b'`: both strings were turned into the number 0. Use `CONCAT()`. **Postgres:** `||` is concatenation, and with a NULL operand it returns NULL.



### Date and time functions

Pull a field out of a date, add or subtract an interval, measure the gap between two dates, and turn a date into text.

```sql
SELECT YEAR('2024-03-15')       AS yr,
       MONTH('2024-03-15')      AS mon,
       DAY('2024-03-15')        AS d,
       DAYOFWEEK('2024-03-15')  AS dow_sun1,
       WEEKDAY('2024-03-15')    AS dow_mon0,
       DAYNAME('2024-03-15')    AS dayname,
       QUARTER('2024-03-15')    AS q;
```

| yr | mon | d | dow_sun1 | dow_mon0 | dayname | q |
|---|---|---|---|---|---|---|
| 2024 | 3 | 15 | 6 | 4 | Friday | 1 |

```sql
SELECT DATEDIFF('2024-03-15', '2024-03-01')                         AS days_between,
       DATE_ADD('2024-03-15', INTERVAL 7 DAY)                       AS next_week,
       DATE_SUB('2024-03-15', INTERVAL 1 MONTH)                     AS month_ago,
       '2024-03-15' + INTERVAL 1 YEAR                               AS next_year,
       LAST_DAY('2024-02-10')                                       AS month_end,
       TIMESTAMPDIFF(YEAR, '2000-01-01', '2024-03-15')              AS age_years,
       TIMESTAMPDIFF(HOUR, '2024-03-15 08:00:00', '2024-03-16 10:30:00') AS hours;
```

| days_between | next_week | month_ago | next_year | month_end | age_years | hours |
|---|---|---|---|---|---|---|
| 14 | 2024-03-22 | 2024-02-15 | 2025-03-15 | 2024-02-29 | 24 | 26 |

_Date to text and text to date — DATE_FORMAT and STR_TO_DATE_

```sql
SELECT DATE_FORMAT('2024-03-15 14:05:09', '%Y-%m')    AS ym,
       DATE_FORMAT('2024-03-15 14:05:09', '%d %b %Y') AS pretty,
       DATE_FORMAT('2024-03-15 14:05:09', '%H:%i')    AS hm,
       STR_TO_DATE('15/03/2024', '%d/%m/%Y')          AS parsed,
       DATE_FORMAT('2024-03-15', '%Y-%m-01')          AS month_start;
```

| ym | pretty | hm | parsed | month_start |
|---|---|---|---|---|
| 2024-03 | 15 Mar 2024 | 14:05 | 2024-03-15 | 2024-03-01 |

_Orders per month — DATE_FORMAT as the group key (MySQL's DATE_TRUNC)_

```sql
SELECT DATE_FORMAT(order_date, '%Y-%m') AS month, COUNT(*) AS orders, SUM(amount) AS total
FROM orders
GROUP BY month
ORDER BY month;
```

| month | orders | total |
|---|---|---|
| 2024-01 | 2 | 13000.00 |
| 2024-02 | 4 | 6000.00 |
| 2024-03 | 6 | 30000.00 |

**What to notice.** The format codes are `%Y` year, `%m` month, `%d` day, `%H` hour, `%i` minute, `%s` second, `%b` short month name. MySQL lets `GROUP BY` use a SELECT alias (`GROUP BY month`). `CURDATE()`, `NOW()` and `CURRENT_TIMESTAMP` return the current date or time, so their output changes on every run. `DAYOFWEEK` counts Sunday as 1; `WEEKDAY` counts Monday as 0. **Postgres:** `EXTRACT(YEAR FROM d)`, `DATE_TRUNC('month', d)`, `AGE(a, b)` and `d + INTERVAL '7 days'`; MySQL has no `DATE_TRUNC` and no `AGE`.

> [!WARNING]
> **Subtracting dates with `-` does not give days.** MySQL turns each date into a number (20240402) and subtracts the numbers:
>
> ```sql
> SELECT DATE '2024-04-02' - DATE '2024-03-30' AS wrong_days,      -- 72
>        DATEDIFF('2024-04-02', '2024-03-30')  AS right_days;      -- 3
> ```
>
> The answer is right only by accident when both dates are in the same month. With plain strings (`'2024-04-02' - '2024-03-30'`) it is 0, with warnings. Use `DATEDIFF` for days and `TIMESTAMPDIFF(unit, a, b)` for any other unit. **Postgres:** `date - date` is the number of days.

| Type | Stores | Note |
|---|---|---|
| `DATE` | a calendar day | no time part |
| `DATETIME` | a date and a time exactly as written | no time-zone conversion; years 1000 to 9999 *(manual)* |
| `TIMESTAMP` | a moment, kept as UTC and shown in the session time zone | years 1970 to 2038 *(manual)* |

`orders.order_date` is a `DATETIME`, which is why `BETWEEN '2024-03-01' AND '2024-03-31'` misses the afternoon of the 31st (section 1).



### Numbers: division, rounding and the TRUNCATE function

```sql
SELECT 5 / 2          AS slash,
       5 DIV 2        AS div_fn,
       17 % 5         AS modulo,
       MOD(17, 5)     AS mod_fn,
       ROUND(2.567, 2)  AS rounded,
       TRUNCATE(2.567, 2) AS truncated,
       ROUND(1234, -2)  AS hundreds,
       CEIL(2.1)      AS ceil_fn,
       FLOOR(2.9)     AS floor_fn,
       FLOOR(-2.1)    AS floor_neg,
       ABS(-7)        AS abs_fn,
       GREATEST(3, 9, 4) AS greatest_fn,
       LEAST(3, 9, 4)    AS least_fn,
       POW(2, 10)     AS pow_fn;
```

| slash | div_fn | modulo | mod_fn | rounded | truncated | hundreds | ceil_fn | floor_fn | floor_neg | abs_fn | greatest_fn | least_fn | pow_fn |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2.5000 | 2 | 2 | 2 | 2.57 | 2.56 | 1200 | 3 | 2 | -3 | 7 | 9 | 3 | 1024 |

_ROUND at exactly .5 — exact numbers and floating-point numbers differ_

```sql
SELECT ROUND(2.5) AS dec_half, ROUND(2.5E0) AS float_half, ROUND(3.5E0) AS float_half2, ROUND(-2.5) AS neg_half;
```

| dec_half | float_half | float_half2 | neg_half |
|---|---|---|---|
| 3 | 2 | 4 | -3 |

**What to notice.** In MySQL `/` is always a decimal division: `5 / 2` is 2.5000, and `6 / 2` is 3.0000. `DIV` is the integer division (2). `TRUNCATE(x, d)` here is a function that cuts the number to `d` decimals without rounding (2.56); it is unrelated to the `TRUNCATE TABLE` statement in section 7. `ROUND` on an exact `DECIMAL` rounds a .5 away from zero (3 and -3), while on a floating-point literal (`2.5E0`) it rounds to the nearest even number (2 and 4). Money belongs in `DECIMAL`, never in `FLOAT`. **Postgres:** `5 / 2` is 2 (integer division) and needs a cast to give 2.5.



### Conditionals, casts and implicit conversion

`CAST(x AS type)` and `CONVERT(x, type)` change the type explicitly. MySQL also converts silently when two different types meet, which is where the surprises come from.

```sql
SELECT CAST('42' AS UNSIGNED) + 8              AS casted,
       CAST(2.567 AS SIGNED)                   AS to_int,
       CAST(5 AS DECIMAL(10,2))                AS as_decimal,
       CAST('2024-03-15 10:00:00' AS DATE)     AS to_date,
       CONVERT('7', SIGNED)                    AS conv,
       '10' + 5                                AS implicit,
       '3abc' + 1                              AS partial;
```

| casted | to_int | as_decimal | to_date | conv | implicit | partial |
|---|---|---|---|---|---|---|
| 50 | 3 | 5.00 | 2024-03-15 | 7 | 15 | 4 |

**What to notice.** `CAST(2.567 AS SIGNED)` rounds to 3, it does not cut. `'10' + 5` converts the text to a number (15), and `'3abc' + 1` keeps the digits it can read (4) and raises a warning instead of an error. The target types `CAST` accepts are `SIGNED`, `UNSIGNED`, `DECIMAL(p,s)`, `CHAR`, `DATE`, `DATETIME` and `JSON` *(manual)*; `'3abc' + 1` warns in a `SELECT`. **Postgres:** `x::int` is the shorthand; `'3abc' + 1` is an error there.

> [!WARNING]
> **Comparing text with a number turns the text into a number.** Any text that does not start with a digit becomes 0, so it equals 0:
>
> ```sql
> SELECT COUNT(*) FROM customers WHERE name = 0;   -- 8: every customer, plus 8 warnings
> ```
>
> The same rule makes an index on a text column useless when the query passes a number (section 9).



### JSON basics

A `JSON` column stores a validated document. `->` extracts a value as JSON (strings keep their quotes); `->>` extracts it as plain text.

```sql
CREATE TABLE js (id INT PRIMARY KEY, doc JSON);
INSERT INTO js VALUES (1, '{"name": "Asha", "tags": ["a", "b"], "addr": {"city": "Chennai"}}');

SELECT doc->'$.addr.city'  AS quoted,
       doc->>'$.addr.city' AS plain,
       JSON_EXTRACT(doc, '$.tags[1]') AS second_tag
FROM js;
```

| quoted | plain | second_tag |
|---|---|---|
| "Chennai" | Chennai | "b" |

**What to notice.** The path starts with `$`, then `.key` for an object field and `[n]` for an array position (from 0). `->>` is `JSON_UNQUOTE(JSON_EXTRACT(...))`. Filter on a field with `WHERE doc->>'$.addr.city' = 'Chennai'`; an index on it needs a generated column *(manual)*. **Postgres:** `jsonb` with `->`, `->>` and `@>`.



## 7. Defining and changing data

The examples in this section that change `customers`, `orders` or `products` run inside a transaction that ends with `ROLLBACK`, so the sample data stays as it was. Section 8 explains transactions.

### CREATE TABLE and data types

```sql
CREATE TABLE accounts (
  account_id INT AUTO_INCREMENT PRIMARY KEY,
  email      VARCHAR(100) NOT NULL UNIQUE,
  balance    DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  status     ENUM('active','blocked') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_balance CHECK (balance >= 0)
);

DESCRIBE accounts;
```

| Field | Type | Null | Key | Default | Extra |
|---|---|---|---|---|---|
| account_id | int | NO | PRI | NULL | auto_increment |
| email | varchar(100) | NO | UNI | NULL | |
| balance | decimal(12,2) | NO | | 0.00 | |
| status | enum('active','blocked') | NO | | active | |
| created_at | timestamp | NO | | CURRENT_TIMESTAMP | DEFAULT_GENERATED |

_Constraints at work_

```sql
INSERT INTO accounts (email) VALUES ('a@x.com');
INSERT INTO accounts (email, balance) VALUES ('b@x.com', 100), ('c@x.com', 250.50);

INSERT INTO accounts (email) VALUES ('a@x.com');
-- ERROR 1062 (23000): Duplicate entry 'a@x.com' for key 'accounts.email'

INSERT INTO accounts (email, balance) VALUES ('d@x.com', -5);
-- ERROR 3819 (HY000): Check constraint 'chk_balance' is violated.
```

```sql
CREATE TABLE transfers (
  transfer_id INT AUTO_INCREMENT PRIMARY KEY,
  account_id  INT NOT NULL,
  amount      DECIMAL(12,2) NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts (account_id) ON DELETE CASCADE
);

INSERT INTO transfers (account_id, amount) VALUES (99, 10);
-- ERROR 1452 (23000): Cannot add or update a child row: a foreign key constraint fails (...)
```

**What to notice.** A column left out of `INSERT` gets its `DEFAULT`, or NULL if it has none (and an error if it is `NOT NULL` without a default). `AUTO_INCREMENT` fills the key. `ON DELETE CASCADE` removes the child rows when the parent row goes; the default is to refuse. A foreign key also creates an index on the child column (`account_id` shows `MUL` in `SHOW COLUMNS`). `CHECK` is enforced from MySQL 8.0.16 on *(manual)*. **Postgres:** `SERIAL` or `GENERATED ... AS IDENTITY` instead of `AUTO_INCREMENT`, `BOOLEAN` and `TIMESTAMP` without the 2038 limit.

| Need | Type | Note |
|---|---|---|
| Whole numbers | `INT`, `BIGINT` | `BIGINT` for ids that can pass about 2 billion |
| Money, exact decimals | `DECIMAL(p, s)` | exact; `FLOAT` and `DOUBLE` are approximate and drift |
| Short text | `VARCHAR(n)` | stores only the length used; `CHAR(n)` is fixed width |
| Long text | `TEXT` | cannot take a plain default value *(manual)* |
| Fixed set of values | `ENUM('a','b')` | stored as a number, shown as text |
| Yes or no | `BOOLEAN` | an alias for `TINYINT(1)`: `TRUE` is 1, `FALSE` is 0 |
| Date and time | `DATE`, `DATETIME`, `TIMESTAMP` | see section 6 |

The defaults of a new table (`ENGINE=InnoDB`, `utf8mb4`) are visible with `SHOW CREATE TABLE`:

```sql
CREATE TABLE tiny (id INT PRIMARY KEY, v VARCHAR(5));
SHOW CREATE TABLE tiny\G          -- \G is a mysql-client shortcut that prints one column per line
```

```text
Create Table: CREATE TABLE `tiny` (
  `id` int NOT NULL,
  `v` varchar(5) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
```

> [!WARNING]
> **`LAST_INSERT_ID()` after a multi-row insert returns the first id of the batch, not the last.** The two-row `INSERT` above created ids 2 and 3, and `SELECT LAST_INSERT_ID()` returned 2. The value is kept per connection, so another session's inserts do not change it.



### ALTER TABLE — change a table's structure

```sql
ALTER TABLE accounts ADD COLUMN city VARCHAR(50) AFTER email;

-- the new column is NULL in the existing rows, so a NOT NULL change is refused:
ALTER TABLE accounts MODIFY COLUMN city VARCHAR(80) NOT NULL DEFAULT 'unknown';
-- ERROR 1265 (01000): Data truncated for column 'city' at row 1

ALTER TABLE accounts RENAME COLUMN city TO home_city;
ALTER TABLE accounts DROP COLUMN home_city;
ALTER TABLE accounts ADD INDEX idx_status (status);
```

**What to notice.** `ADD COLUMN`, `MODIFY COLUMN` (change the type or the constraints; restate the whole definition), `RENAME COLUMN`, `DROP COLUMN`, `ADD INDEX`, `ADD CONSTRAINT`. To tighten a column to `NOT NULL`, fix the NULLs first (`UPDATE ... SET city = 'unknown' WHERE city IS NULL`). Each `ALTER` commits by itself (section 8). **Postgres:** `ALTER COLUMN ... TYPE`, `SET NOT NULL`.



### Looking around a database

```sql
SELECT DATABASE() AS current_db, VERSION() AS version;
```

| current_db | version |
|---|---|
| practice | 8.4.13 |

| Command | Shows |
|---|---|
| `SHOW DATABASES;` | every database on the server |
| `USE practice;` | switch the current database |
| `SHOW TABLES;` | tables (and views) of the current database |
| `DESCRIBE orders;` or `SHOW COLUMNS FROM orders;` | columns, types, keys, defaults |
| `SHOW CREATE TABLE orders;` | the full `CREATE TABLE` statement |
| `SHOW INDEX FROM orders;` | every index and its columns (section 9) |
| `SHOW FULL TABLES WHERE Table_type = 'VIEW';` | views only |
| `SHOW WARNINGS;` | the warnings of the last statement |



### DELETE vs TRUNCATE vs DROP

All three remove data, but they are different kinds of statement. `DELETE` is DML and works row by row. `TRUNCATE TABLE` and `DROP TABLE` are DDL: they work on the whole table and cannot be rolled back.

| | `DELETE` | `TRUNCATE TABLE` | `DROP TABLE` |
|---|---|---|---|
| Removes | the rows that match `WHERE`, or all rows without it | all rows, keeps the table | the table: rows, columns, indexes |
| `WHERE` | yes | no | no |
| Rollback | yes, inside a transaction | no: it commits | no: it commits |
| `AUTO_INCREMENT` counter | keeps counting | restarts at 1 | gone with the table |
| Rows affected shown | the real count | 0 | 0 |
| Fires `DELETE` triggers | yes | no *(manual)* | no *(manual)* |
| Table referenced by a foreign key | allowed while no child row points at the row | refused | refused (`ERROR 3730`) |
| 1,000,000 rows (example timing) | 3.27 s | 0.15 s | about 0.1 s |

_The counter and the rows-affected figure_

```sql
CREATE TABLE t_demo (id INT AUTO_INCREMENT PRIMARY KEY, v VARCHAR(10));
INSERT INTO t_demo (v) VALUES ('a'), ('b'), ('c');

DELETE FROM t_demo;
-- Query OK, 3 rows affected

INSERT INTO t_demo (v) VALUES ('d');
SELECT * FROM t_demo;
```

| id | v |
|---|---|
| 4 | d |

```sql
TRUNCATE TABLE t_demo;
-- Query OK, 0 rows affected

INSERT INTO t_demo (v) VALUES ('e');
SELECT * FROM t_demo;
```

| id | v |
|---|---|
| 1 | e |

_Rollback — DELETE comes back, TRUNCATE does not_

```sql
START TRANSACTION;
DELETE FROM t_demo;
ROLLBACK;
SELECT COUNT(*) AS after_delete_rollback FROM t_demo;     -- 1: the row is back

START TRANSACTION;
TRUNCATE TABLE t_demo;
ROLLBACK;
SELECT COUNT(*) AS after_truncate_rollback FROM t_demo;   -- 0: the row is gone for good
```

_Foreign keys — what each statement does to a referenced table_

```sql
TRUNCATE TABLE orders;
-- ERROR 1701 (42000): Cannot truncate a table referenced in a foreign key constraint
--   (`practice`.`order_items`, CONSTRAINT `order_items_ibfk_1`)

DELETE FROM orders;
-- ERROR 1451 (23000): Cannot delete or update a parent row: a foreign key constraint fails ...

DROP TABLE accounts;
-- ERROR 3730 (HY000): Cannot drop table 'accounts' referenced by a foreign key constraint
--   'transfers_ibfk_1' on table 'transfers'.
```

**What to notice.** `TRUNCATE` is refused even when the child table is empty; the check is on the constraint, not on the rows. The `0 rows affected` after a `TRUNCATE` is not a failure: the statement does not count rows. After `DELETE FROM t` the next id continues (4), after `TRUNCATE` it restarts (1). `TRUNCATE` needs the `DROP` privilege *(manual)*. To clear a table in a test script, `TRUNCATE` is the fast way; in application code with a `WHERE` or a transaction, use `DELETE`. `DROP TABLE IF EXISTS t` does nothing (with a warning) if the table is missing. **Postgres:** `TRUNCATE` can be rolled back there, and `TRUNCATE ... RESTART IDENTITY CASCADE` is a single statement.

> [!WARNING]
> **`CREATE`, `ALTER`, `DROP` and `TRUNCATE` commit the open transaction first.** A row inserted after `START TRANSACTION`, followed by `CREATE TABLE tt2 (b INT)` and then `ROLLBACK`, is still in the table afterwards. DDL cannot be part of a transaction in MySQL. **Postgres:** DDL is transactional.



### INSERT — one row, many rows, from a query

```sql
START TRANSACTION;
INSERT INTO customers (customer_id, name, city, signup_date) VALUES (9, 'Nisha', 'Pune', '2024-01-15');
INSERT INTO customers (customer_id, name) VALUES (10, 'Omar');

SELECT * FROM customers WHERE customer_id >= 9;
ROLLBACK;
```

| customer_id | name | city | signup_date |
|---|---|---|---|
| 9 | Nisha | Pune | 2024-01-15 |
| 10 | Omar | NULL | NULL |

_INSERT ... SELECT and the two ways to copy a table_

```sql
CREATE TABLE orders_archive LIKE orders;                     -- same columns and indexes, no rows
INSERT INTO orders_archive
SELECT * FROM orders WHERE order_date < '2024-02-01';        -- 2 rows affected (orders 1 and 3)

CREATE TABLE orders_copy AS
SELECT order_id, amount FROM orders WHERE status = 'completed';   -- 8 rows, no keys, no indexes
```

**What to notice.** Always list the columns in `INSERT INTO t (a, b) VALUES ...`; without the list the values must match every column in table order, and the statement breaks when a column is added. A multi-row `VALUES` list is one statement and one round trip. `CREATE TABLE ... LIKE` copies the structure and indexes; `CREATE TABLE ... AS SELECT` copies rows and column types but no primary key or indexes (`DESCRIBE orders_copy` shows an empty `Key` column).



### UPDATE — change rows

```sql
START TRANSACTION;
UPDATE orders SET status = 'completed' WHERE order_id = 5;
-- Query OK, 1 row affected   Rows matched: 1  Changed: 1

UPDATE orders SET status = 'completed' WHERE order_id = 5;
-- Query OK, 0 rows affected  Rows matched: 1  Changed: 0
ROLLBACK;
```

_An expression, a join and an ORDER BY with LIMIT_

```sql
START TRANSACTION;

UPDATE orders SET amount = amount * 1.10 WHERE status = 'pending';
-- 2 rows: order 5 becomes 2200.00 and order 9 becomes 6600.00

UPDATE orders o
JOIN customers c ON c.customer_id = o.customer_id
SET o.status = 'vip'
WHERE c.city = 'Mumbai';
-- 2 rows: orders 8 and 9, Karthik's

UPDATE orders SET status = 'archived'
WHERE status = 'cancelled'
ORDER BY order_id LIMIT 1;
-- 1 row: order 7 changes, order 11 does not

ROLLBACK;
```

**What to notice.** "Rows affected" counts rows that actually changed, not rows that matched: the second statement matched order 5 but changed nothing, so it reports 0. `UPDATE ... JOIN` is MySQL's way to update from another table (the join goes before `SET`). `ORDER BY ... LIMIT` limits an update to the first N rows. **Postgres:** `UPDATE ... SET ... FROM other WHERE ...`, and no `LIMIT` in `UPDATE`.

_Safe-updates mode — a seat belt, not a lock_

```sql
SET sql_safe_updates = 1;

UPDATE orders SET status = 'x';
-- ERROR 1175 (HY000): You are using safe update mode and you tried to update a table
--   without a WHERE that uses a KEY column.

DELETE FROM orders;
-- ERROR 1175 (HY000): the same message

UPDATE orders SET status = status WHERE order_id > 0;
-- Query OK, 0 rows affected   Rows matched: 12  Changed: 0

SET sql_safe_updates = 0;
```

**What to notice.** With `sql_safe_updates` on (it is the default in MySQL Workbench), an `UPDATE` or `DELETE` must filter on a key column. The last statement passes the check but still matches all 12 rows, so the setting only blocks the forgotten `WHERE`, not a careless one.



### DELETE — remove rows

```sql
START TRANSACTION;

-- delete the customers who have no order (Priya, plus the two rows inserted above)
DELETE c
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.order_id IS NULL;

-- the oldest cancelled order only
DELETE FROM orders WHERE status = 'cancelled' ORDER BY order_id LIMIT 1;

ROLLBACK;
```

**What to notice.** `DELETE c FROM customers c LEFT JOIN ...` names the table to delete from between `DELETE` and `FROM`; it is the anti-join of section 3 turned into a delete. A parent row that a child still references cannot be deleted (`ERROR 1451`), so delete child rows first or declare `ON DELETE CASCADE`.

> [!WARNING]
> **A subquery cannot read the table that the same `DELETE` or `UPDATE` changes.**
>
> ```sql
> DELETE FROM contacts WHERE id NOT IN (SELECT MIN(id) FROM contacts GROUP BY email);
> -- ERROR 1093 (HY000): You can't specify target table 'contacts' for update in FROM clause
> ```
>
> Wrap the inner query in a derived table: `NOT IN (SELECT keep_id FROM (SELECT MIN(id) AS keep_id FROM contacts GROUP BY email) t)`. The derived table is built first, so the restriction no longer applies.



### Upsert — INSERT or UPDATE in one statement

MySQL has no `ON CONFLICT`. Three statements cover the "insert, or deal with the row that is already there" case, and they behave differently:

```sql
CREATE TABLE stock (sku VARCHAR(10) PRIMARY KEY, qty INT NOT NULL, note VARCHAR(20));
INSERT INTO stock VALUES ('A', 5, 'first'), ('B', 7, 'first');

-- add to the quantity when the sku exists, insert when it does not
INSERT INTO stock (sku, qty) VALUES ('A', 3) AS new
ON DUPLICATE KEY UPDATE qty = stock.qty + new.qty;     -- 2 rows affected (A existed and changed)

INSERT INTO stock (sku, qty) VALUES ('C', 1) AS new
ON DUPLICATE KEY UPDATE qty = stock.qty + new.qty;     -- 1 row affected (C inserted)

INSERT INTO stock (sku, qty) VALUES ('C', 0) AS new
ON DUPLICATE KEY UPDATE qty = stock.qty + new.qty;     -- 0 rows affected (C existed, nothing changed)

SELECT * FROM stock ORDER BY sku;
```

| sku | qty | note |
|---|---|---|
| A | 8 | first |
| B | 7 | first |
| C | 1 | NULL |

```sql
INSERT INTO stock (sku, qty, note) VALUES ('A', 99, 'ignored');
-- ERROR 1062 (23000): Duplicate entry 'A' for key 'stock.PRIMARY'

INSERT IGNORE INTO stock (sku, qty, note) VALUES ('A', 99, 'ignored');
-- Query OK, 0 rows affected, 1 warning     (the duplicate is skipped; SHOW WARNINGS shows error 1062)

REPLACE INTO stock (sku, qty, note) VALUES ('A', 1, 'replaced');
-- Query OK, 2 rows affected                (the old row was deleted, then a new one inserted)
```

| Statement | The key already exists | Rows affected |
|---|---|---|
| `INSERT ... ON DUPLICATE KEY UPDATE` | runs the `UPDATE` part | 1 inserted, 2 updated, 0 unchanged |
| `INSERT IGNORE` | skips the row, keeps the old one | 0, plus a warning |
| `REPLACE INTO` | deletes the old row, inserts the new one | 2 |

**What to notice.** "Duplicate" means any `PRIMARY KEY` or `UNIQUE` index clash, so the statement needs one of them. The `AS new` row alias (8.0.19 and later) names the incoming row: `new.qty`. The older `qty = qty + VALUES(qty)` still runs but raises a deprecation warning. `REPLACE` is a delete plus an insert: columns not listed come back as defaults (the `note` was replaced by the new text), and in a table with foreign keys the delete can cascade or fail. MySQL has **no `RETURNING`**: read the row back with a `SELECT`, or use `LAST_INSERT_ID()` for an auto-increment id. **Postgres:** `INSERT ... ON CONFLICT (sku) DO UPDATE SET qty = stock.qty + EXCLUDED.qty RETURNING *`.



### Views — a saved query

```sql
CREATE VIEW customer_totals AS
SELECT c.customer_id, c.name, COUNT(o.order_id) AS orders, COALESCE(SUM(o.amount), 0) AS total
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.name;

SELECT * FROM customer_totals WHERE total > 8000 ORDER BY customer_id;
```

| customer_id | name | orders | total |
|---|---|---|---|
| 2 | Diya | 3 | 11500.00 |
| 5 | Karthik | 2 | 13000.00 |
| 6 | Sana | 1 | 9000.00 |

**What to notice.** A view stores the query, not the rows: each `SELECT` from it runs the query again on the current data. Use it to hide a join, or to expose only some columns. `CREATE OR REPLACE VIEW` changes it and `DROP VIEW` removes it. A view that groups or joins cannot be updated through `UPDATE` *(manual)*.



## 8. Transactions and locking

### Transactions — all or nothing

A transaction groups statements so that they all take effect (`COMMIT`) or none does (`ROLLBACK`). InnoDB, the default engine, supports them; with `autocommit = 1` (the default) every statement outside `START TRANSACTION` is its own transaction.

```sql
CREATE TABLE acct (id INT PRIMARY KEY, owner VARCHAR(10), balance INT NOT NULL);
INSERT INTO acct VALUES (1, 'Asha', 500), (2, 'Bala', 300);

SELECT @@autocommit AS autocommit, @@transaction_isolation AS isolation, @@innodb_lock_wait_timeout AS lock_wait_s;
```

| autocommit | isolation | lock_wait_s |
|---|---|---|
| 1 | REPEATABLE-READ | 50 |

_A transfer that is rolled back_

```sql
START TRANSACTION;
UPDATE acct SET balance = balance - 200 WHERE id = 1;
UPDATE acct SET balance = balance + 200 WHERE id = 2;
SELECT * FROM acct;
```

| id | owner | balance |
|---|---|---|
| 1 | Asha | 300 |
| 2 | Bala | 500 |

```sql
ROLLBACK;
SELECT * FROM acct;
```

| id | owner | balance |
|---|---|---|
| 1 | Asha | 500 |
| 2 | Bala | 300 |

_SAVEPOINT — undo part of a transaction_

```sql
START TRANSACTION;
UPDATE acct SET balance = balance - 100 WHERE id = 1;
SAVEPOINT after_debit;
UPDATE acct SET balance = balance + 100 WHERE id = 99;      -- no such row: 0 rows affected
ROLLBACK TO SAVEPOINT after_debit;                          -- undoes only what came after the savepoint
UPDATE acct SET balance = balance + 100 WHERE id = 2;
COMMIT;
SELECT * FROM acct;
```

| id | owner | balance |
|---|---|---|
| 1 | Asha | 400 |
| 2 | Bala | 400 |

**What to notice.** Do the arithmetic inside the `UPDATE` (`balance = balance - 200`) rather than reading the balance, computing in the application and writing it back: two sessions doing the read-modify-write at once lose one update. The statements that commit implicitly are the DDL statements (section 7), and `START TRANSACTION` itself commits a transaction that is already open *(manual)*. A transaction that stays open holds its locks, so keep it short. **Postgres:** `BEGIN` also works in MySQL; Postgres runs every statement in a transaction and can roll back DDL.



### Isolation levels — what one transaction sees of another

| Level | A read can see | MySQL InnoDB |
|---|---|---|
| `READ UNCOMMITTED` | rows another transaction has not committed (dirty read) | rarely used |
| `READ COMMITTED` | only committed rows, but a second read may differ (non-repeatable read) | each statement gets a fresh snapshot |
| `REPEATABLE READ` | the same snapshot for the whole transaction | the default |
| `SERIALIZABLE` | as if the transactions ran one after the other | plain `SELECT`s turn into locking reads |

_Two sessions — session B commits an update while session A is inside a transaction_

| Time | Session A | Session B |
|---|---|---|
| t0 | `START TRANSACTION; SELECT balance FROM acct WHERE id = 1;` → 500 | |
| t1 | | `UPDATE acct SET balance = 999 WHERE id = 1;` (autocommit) |
| t3 | `SELECT balance FROM acct WHERE id = 1;` → **500** under `REPEATABLE READ`, **999** under `READ COMMITTED` | |
| t4 | `COMMIT; SELECT balance FROM acct WHERE id = 1;` → 999 | |

**What to notice.** Under `REPEATABLE READ` the first read fixes a snapshot, so A keeps seeing 500 until it commits. `SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;` before the transaction makes the second read return 999. Only those two levels were run here; the `READ UNCOMMITTED` and `SERIALIZABLE` rows of the table come from the manual. A snapshot applies to plain `SELECT`s only; `UPDATE`, `DELETE` and `SELECT ... FOR UPDATE` work on the latest committed row *(manual)*. **Postgres:** the default level is `READ COMMITTED`.



### Locking reads — SELECT ... FOR UPDATE

`SELECT ... FOR UPDATE` reads a row and locks it until the transaction ends, so no other transaction can change it in between. It is the tool for "check, then change" logic such as seat or stock reservation.

_Session A holds the row for 5 seconds; session B tries three ways to get at it_

```sql
-- Session A
START TRANSACTION;
SELECT * FROM acct WHERE id = 1 FOR UPDATE;
-- ... holds the lock, then COMMIT after 5 seconds
```

```sql
-- Session B, one second later
SELECT * FROM acct WHERE id = 1 FOR UPDATE NOWAIT;
-- ERROR 3572 (HY000): Statement aborted because lock(s) could not be acquired immediately and NOWAIT is set.

SELECT * FROM acct ORDER BY id FOR UPDATE SKIP LOCKED;
```

| id | owner | balance |
|---|---|---|
| 2 | Bala | 300 |

```sql
UPDATE acct SET balance = balance + 0 WHERE id = 1;
-- Query OK ... (3.98 sec)     waited for A to commit
```

| Option | Behaviour |
|---|---|
| (none) | waits for the lock, up to `innodb_lock_wait_timeout` (50 s), then `ERROR 1205` *(manual)* |
| `NOWAIT` | fails at once with error 3572 |
| `SKIP LOCKED` | ignores locked rows: `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 1` lets several workers pull different jobs from one queue table |
| `FOR SHARE` | a shared lock: others may read, none may change *(manual)* |

**What to notice.** The blocked `UPDATE` did not fail: it waited about 4 seconds, the time session A still had left, and then ran. Row locks apply to the rows an index lets InnoDB find, so a `WHERE` on an unindexed column can lock far more rows than intended *(manual)*.



### Deadlocks

Two transactions each hold a lock the other needs. InnoDB detects the cycle, rolls one transaction back and lets the other finish.

| Time | Session A | Session B |
|---|---|---|
| t0 | `START TRANSACTION; UPDATE acct SET balance = balance - 10 WHERE id = 1;` | `START TRANSACTION;` |
| t1 | | `UPDATE acct SET balance = balance - 5 WHERE id = 2;` |
| t2 | `UPDATE acct SET balance = balance + 10 WHERE id = 2;` waits for B | |
| t3 | | `UPDATE acct SET balance = balance + 5 WHERE id = 1;` waits for A: a cycle |
| result | `COMMIT` succeeds | `ERROR 1213 (40001): Deadlock found when trying to get lock; try restarting transaction` |

**What to notice.** In this run B was the victim; InnoDB picks the transaction it considers cheaper to undo *(manual)*. The victim's whole transaction is rolled back, so the application must catch error 1213 and run the transaction again. The fix is to take locks in the same order everywhere (always the lower id first), and to keep transactions short. `SHOW ENGINE INNODB STATUS` prints the latest deadlock *(manual)*.



## 9. Indexes and EXPLAIN

An index is a sorted copy of one or more columns that lets the database jump to matching rows instead of reading the whole table. `EXPLAIN` shows how a query will run. The examples use `big_orders`: 1,000,000 rows (`playground/mysql-practice/seed/02-big-orders.sql`), with only the primary key at the start.

### Reading EXPLAIN

```sql
EXPLAIN SELECT order_id, amount FROM big_orders WHERE customer_id = 777;
```

| type | key | rows | Extra |
|---|---|---|---|
| ALL | NULL | 1224911 | Using where |

```sql
CREATE INDEX idx_customer ON big_orders (customer_id);     -- 3.5 seconds on 1,000,000 rows

EXPLAIN SELECT order_id, amount FROM big_orders WHERE customer_id = 777;
```

| type | key | rows | Extra |
|---|---|---|---|
| ref | idx_customer | 28 | NULL |

_EXPLAIN ANALYZE runs the query and shows the real time (milliseconds) next to the estimate_

```text
-- with the index:
-> Index lookup on big_orders using idx_customer (customer_id=777)  (cost=22.6 rows=28) (actual time=6.04..6.04 rows=28 loops=1)

-- the same query forced to ignore its index (IGNORE INDEX):
-> Filter: (big_orders.customer_id = 777)  (cost=136951 rows=24.4) (actual time=138..3338 rows=28 loops=1)
    -> Table scan on big_orders  (cost=136951 rows=1.22e+6) (actual time=23.8..3300 rows=1e+6 loops=1)
```

| `type` | Meaning | Cost |
|---|---|---|
| `const` | one row found by primary key or unique key | best |
| `eq_ref` | one row per row of the previous table, through a unique key (joins) | very good |
| `ref` | a few rows through a non-unique index | good |
| `range` | a slice of an index (`>`, `<`, `BETWEEN`, `LIKE 'x%'`, `IN`) | good |
| `index` | the whole index is read, in order | poor |
| `ALL` | the whole table is read | worst on a big table |

| `Extra` | Meaning |
|---|---|
| `Using where` | rows are still filtered after they are read |
| `Using index` | answered from the index alone: a **covering index**, no table lookup |
| `Using index condition` | the index narrows the rows before the table is read |
| `Using filesort` | the rows are sorted in a separate step, because no index gives the order |
| `Backward index scan` | an index read from the end, for `ORDER BY ... DESC` |

Two more lookups on the same table:

| Query | `type` | `key` | `rows` | `Extra` |
|---|---|---|---|---|
| `WHERE order_id = 500000` | const | PRIMARY | 1 | NULL |
| `SELECT customer_id ... WHERE customer_id = 777` | ref | idx_customer | 28 | Using index |

**What to notice.** Read three things first: `type` (is it `ALL`?), `key` (which index, `NULL` means none) and `rows` (how many rows MySQL expects to examine). The 1,224,911 is an estimate; the table holds 1,000,000. A primary-key lookup is `const` with 1 row. The second lookup reads only `customer_id`, which is inside the index, so the table is never touched: `Using index`. In InnoDB every secondary index also stores the primary key, so a query that selects only `order_id` is covered too. `eq_ref` appears in joins and was not run here *(manual)*. Index syntax: `CREATE INDEX name ON t (col)`, `CREATE UNIQUE INDEX ...`, `ALTER TABLE t ADD INDEX ...`, `DROP INDEX name ON t`. A `UNIQUE` constraint is a unique index.



### What stops MySQL from using an index

Each row is a query on `big_orders` with an index on the column involved. The plan shows whether the index was used.

| Query | `type` | `key` | `rows` | Why |
|---|---|---|---|---|
| `WHERE DATE(order_date) = '2024-12-31'` | ALL | NULL | 1224911 | a function on the column hides it from the index |
| `WHERE order_date >= '2024-12-31' AND order_date < '2025-01-01'` | range | idx_order_date | 1367 | the same filter, written as a range |
| `WHERE phone = 9123456789` | ALL | NULL | 1224911 | `phone` is text and the literal is a number: every row is converted |
| `WHERE phone = '9123456789'` | ref | idx_phone | 1 | the literal has the column's type |
| `WHERE note LIKE 'order note 5000%'` | range | idx_note | 111 | a fixed prefix is a range of the sorted index |
| `WHERE note LIKE '%5000'` | ALL | NULL | 1224911 | a leading wildcard cannot use the order |
| `WHERE order_date >= '2024-12-31'` with only `(customer_id, order_date)` indexed | ALL | NULL | 1224911 | leftmost-prefix rule (below) |

**What to notice.** For `phone = 9123456789` the plan lists the index under `possible_keys` but `key` is `NULL`: the index exists and is not used. The rule behind most of these: the column must appear bare in the condition, with a literal of its own type. Rewrite `YEAR(d) = 2024` as `d >= '2024-01-01' AND d < '2025-01-01'`.



### Composite indexes and the leftmost prefix

An index on `(customer_id, order_date)` is sorted by customer, then by date within each customer. It serves a query that uses its first column, or its first two, but not the second column alone.

```sql
CREATE INDEX idx_cust_date ON big_orders (customer_id, order_date);

SHOW INDEX FROM big_orders;
```

| Key_name | Non_unique | Seq_in_index | Column_name | Cardinality |
|---|---|---|---|---|
| PRIMARY | 0 | 1 | order_id | 1224911 |
| idx_cust_date | 1 | 1 | customer_id | 50173 |
| idx_cust_date | 1 | 2 | order_date | 999306 |

`Cardinality` is the estimated number of distinct values: the higher, the more selective the index. The plans below ran with only this index and the primary key in place.

| Query | `type` | `key_len` | `rows` | `Extra` |
|---|---|---|---|---|
| `WHERE customer_id = 777 AND order_date >= '2024-01-01'` | range | 9 | 18 | Using index condition |
| `WHERE customer_id = 777` | ref | 4 | 28 | NULL |
| `WHERE order_date >= '2024-12-31'` | ALL | NULL | 1224911 | Using where |
| `SELECT customer_id, order_date ... WHERE customer_id = 777` | ref | 4 | 28 | Using index |
| `WHERE customer_id = 777 ORDER BY order_date DESC LIMIT 3` | ref | 4 | 28 | Backward index scan |

**What to notice.** `key_len` shows how much of the index was used: 4 bytes is `customer_id`, 9 is `customer_id` plus `order_date`. The last query needs no sort step, because within one customer the index is already in date order. Put the columns tested with `=` first and the range or sort column last. The fourth query is a covering index: every column it reads is inside the index, so `Using index` and no table access.



### ORDER BY and LIMIT

```sql
EXPLAIN SELECT order_id, amount FROM big_orders ORDER BY order_date DESC LIMIT 5;     -- with an index on order_date
```

| type | key | rows | Extra |
|---|---|---|---|
| index | idx_order_date | 5 | Backward index scan |

```sql
EXPLAIN SELECT order_id, amount FROM big_orders ORDER BY amount DESC LIMIT 5;         -- no index on amount
```

| type | key | rows | Extra |
|---|---|---|---|
| ALL | NULL | 1224911 | Using filesort |

**What to notice.** With a matching index the first query reads 5 index entries and stops. Without one the second query reads and sorts every row to return 5 of them.



### Indexes that do not pay off

An index on `status`, where 80% of the rows are `completed`:

```sql
EXPLAIN ANALYZE SELECT SUM(amount) FROM big_orders WHERE status = 'completed';
-- Index lookup on big_orders using idx_status (status='completed')   (actual time=10.9..4944 rows=800064)   total 5.0 s

EXPLAIN ANALYZE SELECT SUM(amount) FROM big_orders IGNORE INDEX (idx_status) WHERE status = 'completed';
-- Table scan on big_orders                                           (actual time=6.86..3263 rows=1e+6)    total 3.4 s
```

**What to notice.** The optimizer chose the index (its estimate was 612,455 rows, while 800,064 matched), and the query ran slower than the plain table scan: each matching entry sends the engine to the table for the `amount` column. An index helps when it narrows the table to a small share of the rows, roughly under 10 to 20% *(rule of thumb, not a MySQL setting)*. A column with 3 values rarely qualifies on its own.

| Cost of an index | Detail |
|---|---|
| Storage | a sorted copy of the indexed columns |
| Writes | every `INSERT`, `UPDATE` of an indexed column and `DELETE` also updates each index |
| Build time | 3.5 to 4.7 seconds per single-column index on 1,000,000 rows here |

> [!IMPORTANT]
> **Index the columns that appear in `WHERE`, `JOIN ... ON` and `ORDER BY` of the queries that are slow and selective, and nothing else.** Read the plan before and after: `type` should leave `ALL` and `rows` should drop.



## 10. Interview patterns

### Consecutive days (islands)

Consecutive dates minus their row number give one constant per run. Group by that constant to get each streak.

```sql
SELECT customer_id, login_date,
       ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY login_date) AS rn,
       DATE_SUB(login_date, INTERVAL ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY login_date) DAY) AS grp
FROM logins
WHERE customer_id = 1
ORDER BY login_date;
```

| customer_id | login_date | rn | grp |
|---|---|---|---|
| 1 | 2024-03-01 | 1 | 2024-02-29 |
| 1 | 2024-03-02 | 2 | 2024-02-29 |
| 1 | 2024-03-03 | 3 | 2024-02-29 |
| 1 | 2024-03-05 | 4 | 2024-03-01 |
| 1 | 2024-03-06 | 5 | 2024-03-01 |

```sql
WITH streaks AS (
    SELECT customer_id, login_date,
           DATE_SUB(login_date, INTERVAL ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY login_date) DAY) AS grp
    FROM logins
)
SELECT customer_id, MIN(login_date) AS streak_start, MAX(login_date) AS streak_end, COUNT(*) AS days
FROM streaks
GROUP BY customer_id, grp
ORDER BY customer_id, streak_start;
```

| customer_id | streak_start | streak_end | days |
|---|---|---|---|
| 1 | 2024-03-01 | 2024-03-03 | 3 |
| 1 | 2024-03-05 | 2024-03-06 | 2 |
| 2 | 2024-03-01 | 2024-03-01 | 1 |
| 2 | 2024-03-03 | 2024-03-07 | 5 |
| 5 | 2024-03-02 | 2024-03-02 | 1 |

**What to notice.** A gap in the dates makes the row number fall behind, so `grp` changes: 2024-02-29 for the first run, 2024-03-01 for the second. The longest streak per customer is `MAX(days)` over this result (customer 1: 3, customer 2: 5, customer 5: 1). `login_date` must be unique per customer, or `ROW_NUMBER` skews the groups; use `SELECT DISTINCT` first when it is not.

_The gap between one login and the next — LAG with DATEDIFF_

```sql
SELECT customer_id, login_date,
       LAG(login_date) OVER (PARTITION BY customer_id ORDER BY login_date) AS prev_login,
       DATEDIFF(login_date, LAG(login_date) OVER (PARTITION BY customer_id ORDER BY login_date)) AS gap_days
FROM logins
WHERE customer_id = 2
ORDER BY login_date;
```

| customer_id | login_date | prev_login | gap_days |
|---|---|---|---|
| 2 | 2024-03-01 | NULL | NULL |
| 2 | 2024-03-03 | 2024-03-01 | 2 |
| 2 | 2024-03-04 | 2024-03-03 | 1 |
| 2 | 2024-03-05 | 2024-03-04 | 1 |
| 2 | 2024-03-06 | 2024-03-05 | 1 |
| 2 | 2024-03-07 | 2024-03-06 | 1 |

A `gap_days` above 1 marks the start of a new streak.



### Percent of total

```sql
SELECT status, COUNT(*) AS n,
       ROUND(100 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct
FROM orders
GROUP BY status
ORDER BY status;
```

| status | n | pct |
|---|---|---|
| cancelled | 2 | 16.7 |
| completed | 8 | 66.7 |
| pending | 2 | 16.7 |

```sql
SELECT order_id, status, amount, ROUND(100 * amount / SUM(amount) OVER (), 1) AS pct_of_total
FROM orders
WHERE amount IS NOT NULL
ORDER BY pct_of_total DESC
LIMIT 3;
```

| order_id | status | amount | pct_of_total |
|---|---|---|---|
| 10 | completed | 9000.00 | 18.4 |
| 3 | completed | 8000.00 | 16.3 |
| 8 | completed | 7000.00 | 14.3 |

**What to notice.** `SUM(COUNT(*)) OVER ()` is a window function over the grouped result: the groups are formed first, then the window adds up their counts. The second query divides each order by the total of the rows that survive the `WHERE` (49,000).



### Find and delete duplicates

```sql
CREATE TABLE contacts (id INT AUTO_INCREMENT PRIMARY KEY, email VARCHAR(50), name VARCHAR(20));
INSERT INTO contacts (email, name) VALUES
  ('a@x.com','Asha'), ('b@x.com','Bala'), ('a@x.com','Asha 2'),
  ('c@x.com','Charu'), ('b@x.com','Bala 2'), ('a@x.com','Asha 3');

-- which emails are duplicated, and how many copies
SELECT email, COUNT(*) AS copies FROM contacts GROUP BY email HAVING COUNT(*) > 1 ORDER BY email;
```

| email | copies |
|---|---|
| a@x.com | 3 |
| b@x.com | 2 |

```sql
-- the extra rows: every row after the first one of its email
SELECT id, email
FROM (SELECT id, email, ROW_NUMBER() OVER (PARTITION BY email ORDER BY id) AS rn FROM contacts) t
WHERE rn > 1
ORDER BY id;
```

| id | email |
|---|---|
| 3 | a@x.com |
| 5 | b@x.com |
| 6 | a@x.com |

_Three ways to delete them and keep the lowest id (each one removes 3 rows, and leaves ids 1, 2 and 4)_

```sql
-- 1. self join
DELETE c1 FROM contacts c1 JOIN contacts c2 ON c1.email = c2.email AND c1.id > c2.id;

-- 2. CTE with ROW_NUMBER (MySQL 8 accepts WITH before DELETE)
WITH d AS (SELECT id, ROW_NUMBER() OVER (PARTITION BY email ORDER BY id) AS rn FROM contacts)
DELETE FROM contacts WHERE id IN (SELECT id FROM d WHERE rn > 1);

-- 3. keep the minimum id per email (the derived table avoids ERROR 1093)
DELETE FROM contacts
WHERE id NOT IN (SELECT keep_id FROM (SELECT MIN(id) AS keep_id FROM contacts GROUP BY email) t);
```

```sql
ALTER TABLE contacts ADD UNIQUE (email);
INSERT INTO contacts (email, name) VALUES ('a@x.com', 'again');
-- ERROR 1062 (23000): Duplicate entry 'a@x.com' for key 'contacts.email'
```

**What to notice.** The lasting fix is the `UNIQUE` index: once it exists, the duplicate cannot come back. `ALTER TABLE ... ADD UNIQUE` fails if duplicates are still in the table, so the clean-up comes first. Test the `SELECT` form before running the `DELETE`.



## 11. MySQL against PostgreSQL

The capstone project uses Postgres, and many interviews use either one. The MySQL column was run on this page; the Postgres column comes from the original sheet and was not re-run.

| Task | MySQL 8.4 | PostgreSQL |
|---|---|---|
| Join strings | `CONCAT(a, b)` (`\|\|` is OR) | `a \|\| b` |
| Case-insensitive match | `LIKE` already ignores case | `ILIKE` |
| NULLs first or last | ASC puts NULLs first; sort by `col IS NULL` to change | `NULLS FIRST` / `NULLS LAST` |
| First row per group | `ROW_NUMBER()` and keep 1 | `DISTINCT ON (col)` |
| Count a category | `SUM(CASE ...)` or `SUM(cond)` | `COUNT(*) FILTER (WHERE cond)` |
| Full outer join | `LEFT JOIN` `UNION` `RIGHT JOIN` | `FULL OUTER JOIN` |
| Subtotals | `GROUP BY a, b WITH ROLLUP` | `ROLLUP`, `CUBE`, `GROUPING SETS` |
| List a group | `GROUP_CONCAT(x ORDER BY x SEPARATOR ', ')` | `STRING_AGG(x, ', ' ORDER BY x)` |
| Cast | `CAST(x AS SIGNED)` | `x::int` |
| `5 / 2` | 2.5000 | 2 |
| Days between dates | `DATEDIFF(a, b)` | `a - b` |
| Truncate a date to the month | `DATE_FORMAT(d, '%Y-%m-01')` | `DATE_TRUNC('month', d)` |
| Upsert | `ON DUPLICATE KEY UPDATE` | `ON CONFLICT ... DO UPDATE` |
| Rows back from a write | none: `SELECT` or `LAST_INSERT_ID()` | `RETURNING *` |
| Auto id | `AUTO_INCREMENT` | `SERIAL` / `IDENTITY` |
| Update from another table | `UPDATE a JOIN b ... SET` | `UPDATE a SET ... FROM b` |
| `TRUNCATE` in a transaction | commits, cannot roll back | can roll back |
| DDL in a transaction | commits implicitly | transactional |
| Quote a column name | backticks | double quotes |
| Plan with timings | `EXPLAIN ANALYZE` (8.0.18 and later) | `EXPLAIN ANALYZE` |



## 12. Keyword glossary

| Keyword | Use it for |
|---|---|
| `SELECT / FROM` | pick columns / table |
| `WHERE` | filter rows (before grouping) |
| `IS NULL / IS NOT NULL / <=>` | test for NULL (never `= NULL`) |
| `AND OR IN BETWEEN` | combine / range conditions |
| `LIKE / REGEXP` | pattern match (`%` `_`) / regular expression |
| `DISTINCT` | drop duplicate rows |
| `ORDER BY LIMIT OFFSET` | sort / cap / paginate |
| `FIELD(x, a, b)` | custom sort order |
| `COUNT SUM AVG MIN MAX` | aggregates (skip NULLs) |
| `COUNT(DISTINCT x)` | number of different values |
| `GROUP BY` | aggregate per group |
| `HAVING` | filter groups (after grouping) |
| `WITH ROLLUP` | subtotals and a grand total |
| `GROUP_CONCAT` | concatenate the values of a group |
| `JOIN / INNER JOIN` | rows matched in both tables |
| `LEFT JOIN` | keep all left rows |
| `SELF / CROSS / RIGHT JOIN` | self-pair / cartesian / keep right |
| `ON / USING` | join match rule |
| `IN (subquery)` | membership in a list |
| `scalar ( SELECT ... )` | single-value subquery |
| `EXISTS / NOT EXISTS` | correlated existence / absence |
| `ANY / ALL` | compare a value to a subquery set |
| `UNION [ALL] / INTERSECT / EXCEPT` | stack result sets (ALL keeps duplicates) |
| `WITH ... AS` / `WITH RECURSIVE` | CTE / recursive CTE |
| `OVER (PARTITION BY ... ORDER BY ...)` | window function |
| `WINDOW w AS (...)` | a named window |
| `ROW_NUMBER RANK DENSE_RANK NTILE` | numbering and buckets within a window |
| `LAG / LEAD / FIRST_VALUE / LAST_VALUE / NTH_VALUE` | read another row of the window |
| `PERCENT_RANK / CUME_DIST` | relative position in a window |
| `... OVER (ORDER BY ... ROWS BETWEEN ...)` | running total / moving window |
| `COALESCE / NULLIF / IFNULL / IF` | NULL handling and two-way choice |
| `CASE WHEN` | conditional logic / pivots |
| `CONCAT CONCAT_WS UPPER LENGTH CHAR_LENGTH SUBSTRING TRIM` | string functions |
| `SUBSTRING_INDEX / LOCATE / REPLACE / LPAD` | split, find, replace, pad |
| `YEAR MONTH DATEDIFF DATE_ADD DATE_FORMAT STR_TO_DATE TIMESTAMPDIFF` | date and time |
| `CAST(x AS t) / CONVERT` | type conversion |
| `ROUND TRUNCATE CEIL FLOOR ABS MOD DIV GREATEST LEAST` | numeric functions |
| `->  ->>  JSON_EXTRACT` | read a value from a JSON column |
| `CREATE / ALTER / DROP TABLE` | define and change structure |
| `AUTO_INCREMENT PRIMARY KEY UNIQUE FOREIGN KEY CHECK DEFAULT` | column and table constraints |
| `INSERT / UPDATE / DELETE` | modify data (UPDATE and DELETE need WHERE) |
| `INSERT ... SELECT / CREATE TABLE ... LIKE / AS SELECT` | copy rows or structure |
| `ON DUPLICATE KEY UPDATE / INSERT IGNORE / REPLACE` | upsert variants |
| `TRUNCATE TABLE` | empty a table fast: DDL, no rollback, counter restarts |
| `CREATE VIEW` | a saved query |
| `START TRANSACTION / COMMIT / ROLLBACK / SAVEPOINT` | transactions |
| `SELECT ... FOR UPDATE [NOWAIT \| SKIP LOCKED]` | lock rows while reading |
| `CREATE INDEX / DROP INDEX / SHOW INDEX` | build, remove, list indexes |
| `EXPLAIN [ANALYZE]` | inspect the query plan |
| `SHOW TABLES / DESCRIBE / SHOW CREATE TABLE` | inspect the schema |



## 13. Traps to remember

> [!WARNING]
> NULL comparisons silently drop rows. Use IS NULL; aggregates skip NULLs; COUNT(col) is not COUNT(\*).

> [!WARNING]
> LEFT JOIN filter placement: a right-table condition goes in ON, not WHERE.

> [!WARNING]
> Rank then filter: compute a rank, then WHERE rnk = N. Don't bolt on LIMIT/OFFSET.

> [!WARNING]
> Anti-joins: 'never / no' means NOT EXISTS on the absent thing (not NOT IN with a nullable list, not the wrong status).

> [!WARNING]
> Read the whole prompt: every qualifier (sort, exact output columns, filter) must land in the query.

> [!WARNING]
> `/` is a decimal division in MySQL (`5 / 2` = 2.5000); `DIV` truncates. In Postgres `5 / 2` is 2.

> [!WARNING]
> UNION removes duplicates, which costs extra work. Use UNION ALL when duplicates are fine.

> [!WARNING]
> MySQL's LIKE and `=` on text ignore case (the default collation). Add BINARY for an exact-case match. In Postgres LIKE is case-sensitive.

> [!WARNING]
> UPDATE / DELETE without WHERE change EVERY row. Test the WHERE as a SELECT first, and wrap the change in a transaction you can roll back.

> [!WARNING]
> `||` is OR in MySQL, so `'a' || 'b'` is 0. Use CONCAT(); it returns NULL if an argument is NULL, and CONCAT_WS skips NULLs.

More traps, by topic:

| Topic | Trap | Rule |
|---|---|---|
| Dates | `BETWEEN '2024-03-01' AND '2024-03-31'` on a `DATETIME` misses the last day | use `>= start AND < first moment of the next period` |
| Dates | `date - date` is not a day count | `DATEDIFF(a, b)` or `TIMESTAMPDIFF` |
| Types | text compared with a number becomes 0: `WHERE name = 0` matches every name | compare like with like |
| Types | `5 / 0` is NULL in a `SELECT` but an error in an `UPDATE` | `x / NULLIF(d, 0)` |
| TRUNCATE | cannot be rolled back, resets `AUTO_INCREMENT`, refused on a table that a foreign key references | use `DELETE` with a `WHERE` or inside a transaction when a rollback may be needed |
| DDL | `CREATE`, `ALTER`, `DROP`, `TRUNCATE` commit the open transaction | keep DDL out of transactions |
| Ids | `LAST_INSERT_ID()` after a multi-row insert is the first id of the batch | read it right after a single-row insert, or compute the range |
| Upsert | `REPLACE` deletes and re-inserts: other columns reset, foreign keys can cascade | prefer `ON DUPLICATE KEY UPDATE` |
| Upsert | there is no `RETURNING` | `SELECT` the row afterwards |
| DELETE | `DELETE ... WHERE id IN (SELECT ... FROM same_table)` is `ERROR 1093` | wrap the subquery in a derived table, or join |
| ALTER | `MODIFY ... NOT NULL` fails while NULLs exist (`ERROR 1265`) | `UPDATE` the NULLs first |
| Fan-out | a one-to-many join repeats the one-side row, so `SUM` inflates | `EXISTS`, or total the many-side first |
| Windows | `LAST_VALUE` with the default frame returns the current row | add `ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING` |
| Windows | a running total over `ORDER BY x` treats ties as one step (default `RANGE` frame) | write `ROWS` for row by row |
| Indexes | `WHERE DATE(col) = ...`, `WHERE text_col = 123` and `LIKE '%x'` cannot use the index | bare column, same type, prefix match |
| Indexes | a composite index `(a, b)` does not serve a filter on `b` alone | the filter must start at the first column |
| Indexes | an index on a column where most rows match makes the query slower | check the plan and the real time |
| Locks | two transactions locking the same rows in opposite order deadlock (`ERROR 1213`) | lock in a fixed order and retry on 1213 |
| Transactions | `REPEATABLE READ` keeps showing the old value until the transaction ends | start a new transaction, or use `READ COMMITTED` |
