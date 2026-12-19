# 13. Practice 13: MySQL, five tasks, up to medium

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Prolific authors | Easy | 3 | | | Solved |
| Q2 | Overdue library loans | Easy | 3 | | | Solved |
| Q3 | Cheapest price tiers | Medium | 4 | | | Solved |
| Q4 | Active two months in a row | Medium | 5 | | | Solved |
| Q5 | Double-booked rooms | Medium | 6 | | | Solved |

**Practice day: 2026-12-18.** Time box: 1 hour 15 minutes in total, 21 points.

**Completed: 2026-12-19.**

## Q1. Prolific authors

Return the `name` of every author who has written at least two books, with the number of their books as `book_count`. The order of rows does not matter.

```sql schema
CREATE TABLE authors (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL);
CREATE TABLE books (id INT PRIMARY KEY, author_id INT NOT NULL, title VARCHAR(60) NOT NULL);
INSERT INTO authors VALUES (1, 'Meera Iyer'), (2, 'Tomas Berg'), (3, 'Lina Okafor'), (4, 'Ravi Menon'), (5, 'Sara Cohen');
INSERT INTO books VALUES
(1, 1, 'Monsoon Letters'), (2, 1, 'The Salt Road'), (3, 1, 'Paper Boats'),
(4, 2, 'Northern Lights'), (5, 3, 'Clay and Fire'), (6, 3, 'Quiet Harbour'),
(7, 4, 'Lantern Street');
```

<!-- solution
SELECT a.name, COUNT(*) AS book_count FROM authors a JOIN books b ON b.author_id = a.id GROUP BY a.id, a.name HAVING COUNT(*) >= 2;
-->

## Q2. Overdue library loans

Today is 2025-03-15. A loan is overdue when the book has not been returned and its due date is before today. Return `member`, `title` and `days_overdue` (the number of days from the due date to today) for every overdue loan. The order of rows does not matter.

```sql schema
CREATE TABLE loans (id INT PRIMARY KEY, member VARCHAR(40) NOT NULL, title VARCHAR(60) NOT NULL, due_date DATE NOT NULL, returned_on DATE NULL);
INSERT INTO loans VALUES
(1, 'Asha', 'Dune', '2025-03-01', NULL),
(2, 'Bilal', 'Emma', '2025-02-20', '2025-02-25'),
(3, 'Chen', 'Ulysses', '2025-03-15', NULL),
(4, 'Divya', 'Beloved', '2025-01-30', NULL),
(5, 'Asha', 'Middlemarch', '2025-03-20', NULL),
(6, 'Emil', 'Kim', '2025-03-10', '2025-03-10'),
(7, 'Bilal', 'Hamlet', '2024-12-31', NULL);
```

<!-- solution
SELECT member, title, DATEDIFF('2025-03-15', due_date) AS days_overdue FROM loans WHERE returned_on IS NULL AND due_date < '2025-03-15';
-->

## Q3. Cheapest price tiers

For each category, return the products whose price is one of the three lowest distinct prices in that category (products sharing a price all count). Return `category`, `name` and `price`. Order: matters, by `category`, then `price`, then `name`, all ascending.

```sql schema
CREATE TABLE products (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, category VARCHAR(30) NOT NULL, price DECIMAL(8,2) NOT NULL);
INSERT INTO products VALUES
(1, 'Pencil', 'Stationery', 0.50),
(2, 'Pen', 'Stationery', 1.20),
(3, 'Marker', 'Stationery', 1.20),
(4, 'Notebook', 'Stationery', 3.00),
(5, 'Stapler', 'Stationery', 6.50),
(6, 'Highlighter', 'Stationery', 3.00),
(7, 'Mug', 'Kitchen', 4.00),
(8, 'Ladle', 'Kitchen', 2.50),
(9, 'Kettle', 'Kitchen', 18.00),
(10, 'Whisk', 'Kitchen', 2.50),
(11, 'Cable', 'Electronics', 5.00),
(12, 'Charger', 'Electronics', 12.00);
```

<!-- solution
SELECT category, name, price FROM (
  SELECT category, name, price, DENSE_RANK() OVER (PARTITION BY category ORDER BY price) AS rnk FROM products
) t WHERE rnk <= 3 ORDER BY category, price, name;
-->

## Q4. Active two months in a row

A user is active in a month when they have a row for it. Return the `user_id` of every user who was active in at least two consecutive calendar months (a December followed by the next January counts). The order of rows does not matter.

```sql schema
CREATE TABLE monthly_activity (user_id INT NOT NULL, active_month DATE NOT NULL, PRIMARY KEY (user_id, active_month));
INSERT INTO monthly_activity VALUES
(1, '2024-01-01'), (1, '2024-02-01'), (1, '2024-03-01'),
(2, '2024-01-01'), (2, '2024-03-01'), (2, '2024-05-01'),
(3, '2024-12-01'), (3, '2025-01-01'),
(4, '2024-06-01'),
(5, '2024-04-01'), (5, '2024-07-01'), (5, '2024-08-01'),
(6, '2023-12-01'), (6, '2025-01-01');
```

<!-- solution
SELECT DISTINCT a.user_id FROM monthly_activity a JOIN monthly_activity b ON b.user_id = a.user_id AND b.active_month = DATE_ADD(a.active_month, INTERVAL 1 MONTH);
-->

## Q5. Double-booked rooms

Two bookings of the same room clash when their stays overlap. A guest checking in on the day another checks out does not clash. Return every clashing pair as `room`, `first_id` and `second_id` (the booking ids, with `first_id` smaller than `second_id`). Order: matters, by `room`, then `first_id`, then `second_id`.

```sql schema
CREATE TABLE bookings (id INT PRIMARY KEY, room VARCHAR(10) NOT NULL, guest VARCHAR(40) NOT NULL, check_in DATE NOT NULL, check_out DATE NOT NULL);
INSERT INTO bookings VALUES
(1, '101', 'Asha', '2025-05-01', '2025-05-05'),
(2, '101', 'Bilal', '2025-05-05', '2025-05-08'),
(3, '101', 'Chen', '2025-05-07', '2025-05-10'),
(4, '102', 'Divya', '2025-05-02', '2025-05-12'),
(5, '102', 'Emil', '2025-05-03', '2025-05-04'),
(6, '102', 'Farah', '2025-05-11', '2025-05-13'),
(7, '103', 'Gita', '2025-05-01', '2025-05-03'),
(8, '103', 'Hari', '2025-05-10', '2025-05-12');
```

<!-- solution
SELECT a.room, a.id AS first_id, b.id AS second_id FROM bookings a JOIN bookings b ON a.room = b.room AND a.id < b.id AND a.check_in < b.check_out AND b.check_in < a.check_out ORDER BY a.room, a.id, b.id;
-->
