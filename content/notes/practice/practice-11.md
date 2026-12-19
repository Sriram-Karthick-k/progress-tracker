# 11. Practice 11: MySQL, five tasks, up to Medium

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Top scorer of each exam | Easy | 3 | | | Solved |
| Q2 | Long subscriptions | Easy | 3 | | | Solved |
| Q3 | Two latest reviews | Medium | 4 | | | Solved |
| Q4 | Share of department payroll | Medium | 5 | | | Solved |
| Q5 | Products bought together | Medium | 6 | | | Solved |

**Practice day: 2026-12-18.** Time box: 1 hour 15 minutes in total, 21 points.

**Completed: 2026-12-18.**

## Q1. Top scorer of each exam

For every exam, return the student(s) with the highest score in it. Students without a score (NULL) do not count. Return `exam`, `name` and `score`. Order: matters, by `exam`, then `name`.

```sql schema
CREATE TABLE students (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL);
CREATE TABLE results (id INT PRIMARY KEY, student_id INT NOT NULL, exam VARCHAR(30) NOT NULL, score INT NULL);
INSERT INTO students VALUES (1, 'Asha'), (2, 'Bilal'), (3, 'Chen'), (4, 'Dina');
INSERT INTO results VALUES
(1, 1, 'Math', 91), (2, 2, 'Math', 85), (3, 3, 'Math', 91),
(4, 1, 'Physics', 78), (5, 2, 'Physics', 88), (6, 4, 'Physics', 72),
(7, 3, 'Art', 95), (8, 4, 'Art', NULL);
```

<!-- solution
SELECT r.exam, s.name, r.score
FROM results r
JOIN students s ON s.id = r.student_id
WHERE r.score = (SELECT MAX(r2.score) FROM results r2 WHERE r2.exam = r.exam)
ORDER BY r.exam, s.name;
-->

## Q2. Long subscriptions

Return every subscription that has ended and lasted more than 30 days between its start and its end date. Return `user_name` and `days` (the number of days it lasted). Order: matters, longest first, then `user_name`.

```sql schema
CREATE TABLE subscriptions (id INT PRIMARY KEY, user_name VARCHAR(40) NOT NULL, start_date DATE NOT NULL, end_date DATE NULL);
INSERT INTO subscriptions VALUES
(1, 'Asha', '2024-01-01', '2024-03-01'),
(2, 'Bilal', '2024-02-01', '2024-03-02'),
(3, 'Chen', '2024-02-10', '2024-03-12'),
(4, 'Dina', '2024-01-15', NULL),
(5, 'Esha', '2023-12-20', '2024-02-01');
```

<!-- solution
SELECT user_name, DATEDIFF(end_date, start_date) AS days
FROM subscriptions
WHERE DATEDIFF(end_date, start_date) > 30
ORDER BY days DESC, user_name;
-->

## Q3. Two latest reviews

For every product, return its two most recent reviews (all of them when it has fewer than two). Return `product`, `reviewer` and `reviewed_on`. Order: matters, by `product`, then newest review first.

```sql schema
CREATE TABLE reviews (id INT PRIMARY KEY, product VARCHAR(30) NOT NULL, reviewer VARCHAR(40) NOT NULL, rating INT NOT NULL, reviewed_on DATE NOT NULL);
INSERT INTO reviews VALUES
(1, 'Lamp', 'Asha', 4, '2024-03-01'),
(2, 'Lamp', 'Bilal', 5, '2024-03-05'),
(3, 'Lamp', 'Chen', 3, '2024-03-09'),
(4, 'Desk', 'Dina', 5, '2024-02-01'),
(5, 'Chair', 'Asha', 2, '2024-01-10'),
(6, 'Chair', 'Esha', 4, '2024-01-20'),
(7, 'Chair', 'Bilal', 5, '2024-02-15'),
(8, 'Chair', 'Chen', 3, '2024-02-16'),
(9, 'Desk', 'Esha', 4, '2024-02-11');
```

<!-- solution
WITH ranked AS (
  SELECT product, reviewer, reviewed_on,
         ROW_NUMBER() OVER (PARTITION BY product ORDER BY reviewed_on DESC) AS rn
  FROM reviews
)
SELECT product, reviewer, reviewed_on
FROM ranked
WHERE rn <= 2
ORDER BY product, reviewed_on DESC;
-->

## Q4. Share of department payroll

For every employee, return the percentage of their department's total salary that they earn, rounded to one decimal place. Return `department`, `name` and `pct`. Order: matters, by `department`, then `name`.

```sql schema
CREATE TABLE staff (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, department VARCHAR(30) NOT NULL, salary INT NOT NULL);
INSERT INTO staff VALUES
(1, 'Asha', 'Sales', 4000), (2, 'Bilal', 'Sales', 6000), (3, 'Chen', 'Sales', 2000),
(4, 'Dina', 'Ops', 5000),
(5, 'Esha', 'Tech', 7000), (6, 'Farid', 'Tech', 7000), (7, 'Gita', 'Tech', 6000);
```

<!-- solution
SELECT department, name,
       ROUND(100 * salary / SUM(salary) OVER (PARTITION BY department), 1) AS pct
FROM staff
ORDER BY department, name;
-->

## Q5. Products bought together

Find every pair of different products that appeared together in at least 2 orders. List each pair once, with the product that comes first alphabetically as `product_a`. Return `product_a`, `product_b` and `orders` (how many orders contained both). Order: matters, most orders first, then `product_a`, then `product_b`.

```sql schema
CREATE TABLE order_items (order_id INT NOT NULL, product VARCHAR(30) NOT NULL, PRIMARY KEY (order_id, product));
INSERT INTO order_items VALUES
(1, 'Bread'), (1, 'Butter'), (1, 'Jam'),
(2, 'Bread'), (2, 'Butter'),
(3, 'Bread'), (3, 'Milk'),
(4, 'Butter'), (4, 'Jam'), (4, 'Milk'),
(5, 'Bread'), (5, 'Butter'), (5, 'Milk');
```

<!-- solution
SELECT a.product AS product_a, b.product AS product_b, COUNT(*) AS orders
FROM order_items a
JOIN order_items b ON a.order_id = b.order_id AND a.product < b.product
GROUP BY a.product, b.product
HAVING COUNT(*) >= 2
ORDER BY orders DESC, product_a, product_b;
-->
