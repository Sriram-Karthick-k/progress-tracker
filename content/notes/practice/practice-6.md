# 6. Practice 6: MySQL, ten tasks, easy to hard

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Customers with no orders | Easy | 3 | 2026-12-15 | 21:30 | Solved |
| Q2 | Shared email addresses | Easy | 3 | 2026-12-15 | 21:33 | Solved |
| Q3 | Sales split by channel | Easy | 3 | 2026-12-15 | 21:49 | Solved |
| Q4 | Second highest salary in each department | Medium | 4 | | | Solved |
| Q5 | Employees paid more than their manager | Medium | 4 | | | Solved |
| Q6 | Account balance after each transaction | Medium | 5 | 2026-12-15 | 22:04 | Solved |
| Q7 | Quick repeat orders | Medium | 5 | | | Solved |
| Q8 | Revenue for every month of 2024 | Medium | 6 | | | Not started |
| Q9 | Login streaks of three days or more | Hard | 8 | | | Not started |
| Q10 | Median salary of each department | Hard | 8 | | | Not started |

**Practice day: 2026-12-15.** Time box: 2 hours 30 minutes in total, 49 points.

**Completed: 2026-12-15.**

## Q1. Customers with no orders

Return the `name` of every customer who has never placed an order.

```sql schema
CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL);
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT NOT NULL, amount DECIMAL(8,2) NOT NULL);
INSERT INTO customers VALUES (1, 'Asha'), (2, 'Bilal'), (3, 'Chen'), (4, 'Divya'), (5, 'Emeka');
INSERT INTO orders VALUES (1, 1, 250.00), (2, 1, 80.50), (3, 3, 120.00), (4, 5, 0.00);
```

<!-- solution
SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;
-->

## Q2. Shared email addresses

Return every email address that belongs to more than one user, with how many users share it. Output columns: `email`, `users`. Treat upper and lower case as the same address.

```sql schema
CREATE TABLE users (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, email VARCHAR(60) NOT NULL);
INSERT INTO users VALUES
(1, 'Farah', 'farah@mail.com'),
(2, 'Gopal', 'gopal@mail.com'),
(3, 'Hana', 'FARAH@mail.com'),
(4, 'Ivan', 'ivan@mail.com'),
(5, 'Jaya', 'gopal@mail.com'),
(6, 'Kofi', 'farah@mail.com'),
(7, 'Lena', 'lena@mail.com');
```

<!-- solution
SELECT LOWER(email) AS email, COUNT(*) AS users FROM users GROUP BY LOWER(email) HAVING COUNT(*) > 1;
-->

## Q3. Sales split by channel

For every product, return how many units were sold online and how many in stores. A product with no sales in a channel shows 0. Output columns: `product`, `online_units`, `store_units`. Order: matters, by `product` ascending.

```sql schema
CREATE TABLE sales (id INT PRIMARY KEY, product VARCHAR(30) NOT NULL, channel VARCHAR(10) NOT NULL, units INT NOT NULL);
INSERT INTO sales VALUES
(1, 'Kettle', 'online', 4),
(2, 'Kettle', 'store', 2),
(3, 'Lamp', 'online', 5),
(4, 'Kettle', 'online', 3),
(5, 'Mug', 'store', 7),
(6, 'Lamp', 'online', 1),
(7, 'Mug', 'store', 2);
```

<!-- solution
SELECT product,
       CAST(COALESCE(SUM(CASE WHEN channel = 'online' THEN units END), 0) AS SIGNED) AS online_units,
       CAST(COALESCE(SUM(CASE WHEN channel = 'store' THEN units END), 0) AS SIGNED) AS store_units
FROM sales GROUP BY product ORDER BY product;
-->

## Q4. Second highest salary in each department

For every department, return the employees who earn the second highest distinct salary of that department. Employees tied on that salary all appear; a department with only one distinct salary has no row. Output columns: `department`, `name`, `salary`.

```sql schema
CREATE TABLE employees (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, department VARCHAR(30) NOT NULL, salary INT NOT NULL);
INSERT INTO employees VALUES
(1, 'Anil', 'Sales', 900),
(2, 'Beth', 'Sales', 900),
(3, 'Carl', 'Sales', 700),
(4, 'Dina', 'Sales', 700),
(5, 'Eli', 'Sales', 500),
(6, 'Fay', 'Tech', 1500),
(7, 'Gus', 'Tech', 1200),
(8, 'Hari', 'Tech', 1200),
(9, 'Iris', 'Ops', 800),
(10, 'Jon', 'Ops', 800),
(11, 'Kim', 'HR', 650),
(12, 'Leo', 'HR', 600);
```

<!-- solution
WITH r AS (
  SELECT department, name, salary, DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rk FROM employees
)
SELECT department, name, salary FROM r WHERE rk = 2;
-->

## Q5. Employees paid more than their manager

Return the employees who earn more than their own manager. Employees with no manager are never listed. Output columns: `employee`, `employee_salary`, `manager`, `manager_salary`. Order: matters, by `employee` ascending.

```sql schema
CREATE TABLE staff (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, salary INT NOT NULL, manager_id INT NULL);
INSERT INTO staff VALUES
(1, 'Rhea', 5000, NULL),
(2, 'Sam', 5500, 1),
(3, 'Tara', 4000, 1),
(4, 'Uday', 4500, 2),
(5, 'Vera', 4000, 2),
(6, 'Wes', 3000, 3),
(7, 'Xena', 4000, 3),
(8, 'Yash', 6000, NULL);
```

<!-- solution
SELECT e.name AS employee, e.salary AS employee_salary, m.name AS manager, m.salary AS manager_salary
FROM staff e JOIN staff m ON m.id = e.manager_id
WHERE e.salary > m.salary ORDER BY e.name;
-->

## Q6. Account balance after each transaction

Each transaction adds to or subtracts from an account (negative `amount` is a withdrawal). For every transaction, return the balance of its account right after it, counting transactions in date order and, on the same date, in `id` order. Output columns: `account_id`, `id`, `txn_date`, `amount`, `balance`. Order: matters, by `account_id` then `txn_date` then `id`.

```sql schema
CREATE TABLE transactions (id INT PRIMARY KEY, account_id INT NOT NULL, txn_date DATE NOT NULL, amount INT NOT NULL);
INSERT INTO transactions VALUES
(1, 101, '2024-03-01', 500),
(2, 102, '2024-03-01', 200),
(3, 101, '2024-03-03', -120),
(4, 101, '2024-03-03', -30),
(5, 102, '2024-03-02', 75),
(6, 101, '2024-03-10', 400),
(7, 102, '2024-03-05', -300),
(8, 103, '2024-03-04', 50);
```

<!-- solution
SELECT account_id, id, txn_date, amount,
       SUM(amount) OVER (PARTITION BY account_id ORDER BY txn_date, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS balance
FROM transactions ORDER BY account_id, txn_date, id;
-->

## Q7. Quick repeat orders

Return the `customer_id` of every customer who placed an order at most 7 days after their own previous order. Each customer appears once. Order: matters, by `customer_id` ascending.

```sql schema
CREATE TABLE purchases (id INT PRIMARY KEY, customer_id INT NOT NULL, order_date DATE NOT NULL);
INSERT INTO purchases VALUES
(1, 1, '2024-01-01'),
(2, 1, '2024-01-09'),
(3, 1, '2024-01-15'),
(4, 2, '2024-02-01'),
(5, 2, '2024-02-20'),
(6, 3, '2024-03-05'),
(7, 4, '2024-01-10'),
(8, 4, '2024-01-17'),
(9, 4, '2024-01-17'),
(10, 5, '2024-04-01'),
(11, 5, '2024-04-09');
```

<!-- solution
WITH p AS (
  SELECT customer_id, order_date,
         LAG(order_date) OVER (PARTITION BY customer_id ORDER BY order_date, id) AS prev_date
  FROM purchases
)
SELECT DISTINCT customer_id FROM p
WHERE prev_date IS NOT NULL AND DATEDIFF(order_date, prev_date) <= 7
ORDER BY customer_id;
-->

## Q8. Revenue for every month of 2024

Return the total revenue of each month of 2024, from January to December, including months with no payments, which show 0. Output columns: `month` (formatted like `2024-03`), `revenue`. Order: matters, by `month` ascending.

```sql schema
CREATE TABLE payments (id INT PRIMARY KEY, paid_on DATE NOT NULL, amount DECIMAL(8,2) NOT NULL);
INSERT INTO payments VALUES
(1, '2024-01-05', 100.00),
(2, '2024-01-28', 50.50),
(3, '2024-02-14', 75.00),
(4, '2024-04-01', 300.00),
(5, '2024-04-30', 20.00),
(6, '2024-07-19', 410.25),
(7, '2024-12-31', 60.00),
(8, '2023-12-31', 999.00),
(9, '2025-01-01', 888.00);
```

<!-- solution
WITH RECURSIVE m AS (
  SELECT DATE('2024-01-01') AS first_day
  UNION ALL
  SELECT DATE_ADD(first_day, INTERVAL 1 MONTH) FROM m WHERE first_day < '2024-12-01'
)
SELECT DATE_FORMAT(m.first_day, '%Y-%m') AS month, COALESCE(SUM(p.amount), 0) AS revenue
FROM m LEFT JOIN payments p ON p.paid_on >= m.first_day AND p.paid_on < DATE_ADD(m.first_day, INTERVAL 1 MONTH)
GROUP BY m.first_day ORDER BY m.first_day;
-->

## Q9. Login streaks of three days or more

A streak is a run of consecutive calendar days on which a user logged in. Return every streak of at least 3 days. A user may log in several times on one day. Output columns: `user_id`, `start_date`, `end_date`, `days`. Order: matters, by `user_id` then `start_date`.

```sql schema
CREATE TABLE logins (id INT PRIMARY KEY, user_id INT NOT NULL, login_date DATE NOT NULL);
INSERT INTO logins VALUES
(1, 1, '2024-05-01'),
(2, 1, '2024-05-02'),
(3, 1, '2024-05-02'),
(4, 1, '2024-05-03'),
(5, 1, '2024-05-04'),
(6, 1, '2024-05-07'),
(7, 1, '2024-05-08'),
(8, 1, '2024-05-10'),
(9, 1, '2024-05-11'),
(10, 1, '2024-05-12'),
(11, 2, '2024-05-01'),
(12, 2, '2024-05-03'),
(13, 2, '2024-05-05'),
(14, 3, '2024-04-29'),
(15, 3, '2024-04-30'),
(16, 3, '2024-05-01'),
(17, 3, '2024-05-02'),
(18, 3, '2024-05-03');
```

<!-- solution
WITH d AS (
  SELECT DISTINCT user_id, login_date FROM logins
), g AS (
  SELECT user_id, login_date,
         DATE_SUB(login_date, INTERVAL ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date) DAY) AS grp
  FROM d
)
SELECT user_id, MIN(login_date) AS start_date, MAX(login_date) AS end_date, COUNT(*) AS days
FROM g GROUP BY user_id, grp HAVING COUNT(*) >= 3
ORDER BY user_id, start_date;
-->

## Q10. Median salary of each department

Return the median salary of every department. For an even number of employees the median is the average of the two middle salaries. Output columns: `department`, `median_salary`. Order: matters, by `department` ascending.

```sql schema
CREATE TABLE workers (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, department VARCHAR(30) NOT NULL, salary INT NOT NULL);
INSERT INTO workers VALUES
(1, 'Asha', 'Design', 4000),
(2, 'Ben', 'Design', 5200),
(3, 'Cara', 'Design', 4800),
(4, 'Dev', 'Finance', 6000),
(5, 'Esha', 'Finance', 6000),
(6, 'Finn', 'Finance', 7000),
(7, 'Gita', 'Finance', 9000),
(8, 'Hugo', 'Legal', 8000),
(9, 'Ida', 'Support', 3000),
(10, 'Joel', 'Support', 3500),
(11, 'Kara', 'Support', 3500),
(12, 'Liam', 'Support', 4100),
(13, 'Mona', 'Support', 9900);
```

<!-- solution
WITH r AS (
  SELECT department, salary,
         ROW_NUMBER() OVER (PARTITION BY department ORDER BY salary, id) AS rn,
         COUNT(*) OVER (PARTITION BY department) AS cnt
  FROM workers
)
SELECT department, AVG(salary) AS median_salary FROM r
WHERE rn IN (FLOOR((cnt + 1) / 2), FLOOR((cnt + 2) / 2))
GROUP BY department ORDER BY department;
-->
