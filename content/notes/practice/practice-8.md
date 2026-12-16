# 8. Practice 8: MySQL, five tasks, up to Medium

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Orders shipped late | Easy | 3 | | | Solved |
| Q2 | Well-stocked categories | Easy | 3 | | | Solved |
| Q3 | Neighbouring free seats | Medium | 4 | | | Solved |
| Q4 | Current contact record | Medium | 5 | | | Solved |
| Q5 | Time to second order | Medium | 6 | | | Solved |

**Practice day: 2026-12-16.** Time box: 1 hour 15 minutes in total, 21 points.

## Q1. Orders shipped late

An order is late when it was shipped more than 3 days after it was placed. Orders that have not shipped yet are not late. Return the `id` of every late order.

Order: matters (by `id`, ascending).

```sql schema
CREATE TABLE orders (id INT PRIMARY KEY, customer VARCHAR(40) NOT NULL, ordered_on DATE NOT NULL, shipped_on DATE NULL);
INSERT INTO orders VALUES
(1, 'Asha', '2024-03-01', '2024-03-03'),
(2, 'Bilal', '2024-03-01', '2024-03-04'),
(3, 'Chen', '2024-03-02', '2024-03-07'),
(4, 'Dara', '2024-03-05', NULL),
(5, 'Esha', '2024-02-27', '2024-03-02'),
(6, 'Farid', '2024-03-10', '2024-03-10'),
(7, 'Gita', '2024-02-26', '2024-03-05');
```

<!-- solution
SELECT id FROM orders WHERE shipped_on IS NOT NULL AND DATEDIFF(shipped_on, ordered_on) > 3 ORDER BY id;
-->

## Q2. Well-stocked categories

A category is well-stocked when it has at least 3 products. For each well-stocked category return `category`, `items` (how many products it has) and `avg_price` (the average price, rounded to 2 decimals).

Order: matters (by `category`, ascending).

```sql schema
CREATE TABLE products (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, category VARCHAR(30) NOT NULL, price DECIMAL(8,2) NOT NULL);
INSERT INTO products VALUES
(1, 'Pen', 'Stationery', 1.50),
(2, 'Notebook', 'Stationery', 4.25),
(3, 'Stapler', 'Stationery', 8.00),
(4, 'Marker', 'Stationery', 2.10),
(5, 'Mouse', 'Electronics', 19.99),
(6, 'Keyboard', 'Electronics', 35.50),
(7, 'Mug', 'Kitchen', 6.00),
(8, 'Kettle', 'Kitchen', 24.00),
(9, 'Spoon Set', 'Kitchen', 12.75),
(10, 'Lamp', 'Home', 29.00),
(11, 'Cushion', 'Home', 15.00),
(12, 'Clock', 'Home', 18.50);
```

<!-- solution
SELECT category, COUNT(*) AS items, ROUND(AVG(price), 2) AS avg_price FROM products GROUP BY category HAVING COUNT(*) >= 3 ORDER BY category;
-->

## Q3. Neighbouring free seats

A cinema row has seats numbered 1, 2, 3, and so on. `free = 1` means the seat is free. Return the `seat_id` of every free seat that has at least one free seat right next to it (the seat number just before or just after).

Order: matters (by `seat_id`, ascending).

```sql schema
CREATE TABLE seats (seat_id INT PRIMARY KEY, free TINYINT NOT NULL);
INSERT INTO seats VALUES
(1, 1), (2, 0), (3, 1), (4, 1), (5, 1), (6, 0), (7, 1), (8, 0), (9, 1), (10, 1);
```

<!-- solution
SELECT DISTINCT a.seat_id FROM seats a JOIN seats b ON b.free = 1 AND ABS(a.seat_id - b.seat_id) = 1 WHERE a.free = 1 ORDER BY a.seat_id;
-->

## Q4. Current contact record

The `contacts` table keeps every version of a contact, and the same person can appear with the email written in different letter cases. Treat emails as equal when they differ only in letter case. For each person return their latest version: `email` (in lower case), `name` and `updated_at`.

Order: matters (by `email`, ascending).

```sql schema
CREATE TABLE contacts (id INT PRIMARY KEY, email VARCHAR(60) NOT NULL, name VARCHAR(40) NOT NULL, updated_at DATETIME NOT NULL);
INSERT INTO contacts VALUES
(1, 'asha@example.com', 'Asha K', '2024-01-05 09:00:00'),
(2, 'Asha@Example.com', 'Asha Kumar', '2024-03-12 14:30:00'),
(3, 'bilal@example.com', 'Bilal', '2024-02-01 10:00:00'),
(4, 'chen@example.com', 'Chen W', '2024-01-20 08:15:00'),
(5, 'CHEN@example.com', 'Chen Wei', '2024-01-20 16:45:00'),
(6, 'chen@example.com', 'C. Wei', '2023-12-31 23:59:59'),
(7, 'dara@example.com', 'Dara S', '2024-04-02 11:00:00');
```

<!-- solution
WITH ranked AS (
  SELECT LOWER(email) AS email, name, updated_at,
         ROW_NUMBER() OVER (PARTITION BY LOWER(email) ORDER BY updated_at DESC) AS rn
  FROM contacts
)
SELECT email, name, updated_at FROM ranked WHERE rn = 1 ORDER BY email;
-->

## Q5. Time to second order

For every customer who has placed at least two orders, return `name` and `days_to_second` (the number of days between their first order and their second order). Orders are ranked by date, and when two orders share a date the one with the smaller `id` comes first. Customers with fewer than two orders are left out.

Order: matters (by `name`, ascending).

```sql schema
CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL);
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT NOT NULL, ordered_on DATE NOT NULL);
INSERT INTO customers VALUES (1, 'Asha'), (2, 'Bilal'), (3, 'Chen'), (4, 'Dara'), (5, 'Esha');
INSERT INTO orders VALUES
(1, 1, '2024-01-10'),
(2, 1, '2024-02-09'),
(3, 1, '2024-05-01'),
(4, 2, '2024-03-03'),
(5, 3, '2024-03-05'),
(6, 3, '2024-03-05'),
(7, 3, '2024-03-20'),
(8, 4, '2024-04-01'),
(9, 4, '2024-04-15'),
(10, 2, '2024-01-01');
```

<!-- solution
WITH ranked AS (
  SELECT customer_id, ordered_on,
         ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY ordered_on, id) AS rn
  FROM orders
)
SELECT c.name, DATEDIFF(s.ordered_on, f.ordered_on) AS days_to_second
FROM ranked f
JOIN ranked s ON s.customer_id = f.customer_id AND s.rn = 2
JOIN customers c ON c.id = f.customer_id
WHERE f.rn = 1
ORDER BY c.name;
-->
