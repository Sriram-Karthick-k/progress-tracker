# 9. Practice 9: MySQL, five tasks, up to Medium

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Spring hires | Easy | 3 | | | Solved |
| Q2 | Total spent by every customer | Easy | 3 | | | Solved |
| Q3 | Month-over-month revenue | Medium | 4 | | | Solved |
| Q4 | Customers who bought the whole range | Medium | 5 | | | Solved |
| Q5 | Warmer than the day before | Medium | 6 | | | Solved |

**Practice day: 2026-12-16.** Time box: 1 hour 15 minutes in total, 21 points.

**Completed: 2026-12-16.**

## Q1. Spring hires

Return the `name` and `hired_on` of every employee hired from 1 March 2024 to 31 May 2024, both days included. Order: matters, by `hired_on` and then by `name`.

```sql schema
CREATE TABLE employees (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, hired_on DATE NOT NULL);
INSERT INTO employees VALUES
(1, 'Farah', '2024-02-29'),
(2, 'Gopal', '2024-03-01'),
(3, 'Hana', '2024-04-15'),
(4, 'Ivan', '2024-04-15'),
(5, 'Jaya', '2024-05-31'),
(6, 'Kiran', '2024-06-01'),
(7, 'Lena', '2023-04-10');
```

<!-- solution
SELECT name, hired_on FROM employees WHERE hired_on BETWEEN '2024-03-01' AND '2024-05-31' ORDER BY hired_on, name;
-->

## Q2. Total spent by every customer

Return the `name` of every customer and `total_spent`, the sum of all their order amounts. A customer with no orders has a total of 0.

```sql schema
CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL);
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT NOT NULL, amount DECIMAL(8,2) NOT NULL);
INSERT INTO customers VALUES (1, 'Asha'), (2, 'Bilal'), (3, 'Chen'), (4, 'Divya');
INSERT INTO orders VALUES
(1, 1, 250.00),
(2, 1, 99.50),
(3, 2, 40.00),
(4, 4, 120.25),
(5, 4, 10.00),
(6, 4, 5.75);
```

<!-- solution
SELECT c.name, COALESCE(SUM(o.amount), 0) AS total_spent FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name;
-->

## Q3. Month-over-month revenue

For every month that has at least one sale, return `sales_month` (as `YYYY-MM`), `revenue` (the total of that month), `prev_revenue` (the revenue of the previous month that has sales, NULL for the first one) and `change` (`revenue` minus `prev_revenue`, NULL for the first one). Order: matters, by `sales_month`.

```sql schema
CREATE TABLE sales (id INT PRIMARY KEY, sold_on DATE NOT NULL, amount DECIMAL(8,2) NOT NULL);
INSERT INTO sales VALUES
(1, '2024-01-05', 100.00),
(2, '2024-01-20', 150.00),
(3, '2024-02-02', 90.00),
(4, '2024-02-28', 60.00),
(5, '2024-02-29', 40.00),
(6, '2024-04-10', 300.00),
(7, '2024-05-01', 120.00),
(8, '2024-05-31', 80.00);
```

<!-- solution
WITH m AS (
  SELECT DATE_FORMAT(sold_on, '%Y-%m') AS sales_month, SUM(amount) AS revenue
  FROM sales GROUP BY DATE_FORMAT(sold_on, '%Y-%m')
)
SELECT sales_month, revenue, LAG(revenue) OVER (ORDER BY sales_month) AS prev_revenue,
       revenue - LAG(revenue) OVER (ORDER BY sales_month) AS `change`
FROM m ORDER BY sales_month;
-->

## Q4. Customers who bought the whole range

Return the `name` of every customer who has bought each of the products of the category `Stationery` at least once.

```sql schema
CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL);
CREATE TABLE products (id INT PRIMARY KEY, name VARCHAR(40) NOT NULL, category VARCHAR(30) NOT NULL);
CREATE TABLE purchases (id INT PRIMARY KEY, customer_id INT NOT NULL, product_id INT NOT NULL);
INSERT INTO customers VALUES (1, 'Asha'), (2, 'Bilal'), (3, 'Chen'), (4, 'Divya');
INSERT INTO products VALUES (1, 'Pen', 'Stationery'), (2, 'Notebook', 'Stationery'), (3, 'Stapler', 'Stationery'), (4, 'Laptop', 'Electronics');
INSERT INTO purchases VALUES
(1, 1, 1), (2, 1, 2), (3, 1, 3), (4, 1, 4),
(5, 2, 1), (6, 2, 1), (7, 2, 2), (8, 2, 3),
(9, 3, 1), (10, 3, 2), (11, 3, 4),
(12, 4, 4);
```

<!-- solution
SELECT c.name
FROM customers c
JOIN purchases p ON p.customer_id = c.id
JOIN products pr ON pr.id = p.product_id AND pr.category = 'Stationery'
GROUP BY c.id, c.name
HAVING COUNT(DISTINCT pr.id) = (SELECT COUNT(*) FROM products WHERE category = 'Stationery');
-->

## Q5. Warmer than the day before

Return the `log_date` of every day whose temperature was higher than on the calendar day right before it. A day whose previous calendar day has no reading is not compared.

```sql schema
CREATE TABLE weather (log_date DATE PRIMARY KEY, temp INT NOT NULL);
INSERT INTO weather VALUES
('2024-03-01', 10),
('2024-03-02', 12),
('2024-03-03', 11),
('2024-03-04', 15),
('2024-03-06', 18),
('2024-03-07', 18),
('2024-03-08', 20);
```

<!-- solution
SELECT w.log_date FROM weather w JOIN weather p ON p.log_date = DATE_SUB(w.log_date, INTERVAL 1 DAY) WHERE w.temp > p.temp;
-->
