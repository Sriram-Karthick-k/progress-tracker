# 15. Practice 15: MySQL, five tasks, easy to medium

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Variety made at each plant | Easy | 3 | | | Solved |
| Q2 | Plan in force when each message was sent | Medium | 4 | | | Solved |
| Q3 | Donations by size band | Medium | 4 | | | Not started |
| Q4 | Prescriptions filled within a day | Medium | 5 | | | Not started |
| Q5 | Three-day average of billed hours | Medium | 6 | | | Not started |

**Practice day: 2026-12-20.** Time box: 1 hour 15 minutes in total, 22 points.

## Q1. Variety made at each plant

A factory group wants to know how varied each plant's output is. Return, for every plant, its `plant_name` and `product_count`: the number of different products it has produced (a product made in many runs counts once). A plant that has produced nothing shows 0.

Order: matters, by `plant_name`.

```sql schema
CREATE TABLE plants (id INT PRIMARY KEY, plant_name VARCHAR(40) NOT NULL);
CREATE TABLE production_runs (id INT PRIMARY KEY, plant_id INT NOT NULL, product_code VARCHAR(10) NOT NULL, run_date DATE NOT NULL, units INT NOT NULL);
INSERT INTO plants VALUES (1, 'Pune Works'), (2, 'Chennai Foundry'), (3, 'Hosur Assembly'), (4, 'Nashik Mill');
INSERT INTO production_runs VALUES
(1, 1, 'GBX-10', '2024-05-02', 500),
(2, 1, 'GBX-10', '2024-05-09', 450),
(3, 1, 'AXL-22', '2024-05-10', 300),
(4, 2, 'CST-01', '2024-05-03', 1200),
(5, 2, 'CST-01', '2024-05-04', 1100),
(6, 2, 'CST-01', '2024-05-05', 900),
(7, 3, 'GBX-10', '2024-05-06', 200),
(8, 3, 'AXL-22', '2024-05-07', 250),
(9, 3, 'HUB-07', '2024-05-08', 400),
(10, 3, 'HUB-07', '2024-05-09', 380);
```

<!-- solution
SELECT p.plant_name, COUNT(DISTINCT r.product_code) AS product_count
FROM plants p LEFT JOIN production_runs r ON r.plant_id = p.id
GROUP BY p.id, p.plant_name
ORDER BY p.plant_name;
-->

## Q2. Plan in force when each message was sent

Users change their messaging plan over time, and each change is recorded with the date it took effect. Return one row per message with `message_id` and the `plan` its sender was on the day it was sent (a plan applies from its effective date until the next change). Leave out messages sent before the sender's first plan.

Order: matters, by `message_id`.

```sql schema
CREATE TABLE plan_history (user_id INT NOT NULL, plan VARCHAR(20) NOT NULL, effective_from DATE NOT NULL, PRIMARY KEY (user_id, effective_from));
CREATE TABLE messages (id INT PRIMARY KEY, user_id INT NOT NULL, sent_on DATE NOT NULL);
INSERT INTO plan_history VALUES
(1, 'free', '2024-01-01'),
(1, 'pro', '2024-03-10'),
(1, 'team', '2024-06-01'),
(2, 'pro', '2024-02-15'),
(3, 'free', '2024-04-01'),
(3, 'pro', '2024-04-20');
INSERT INTO messages VALUES
(101, 1, '2024-02-01'),
(102, 1, '2024-03-10'),
(103, 1, '2024-05-31'),
(104, 1, '2024-06-01'),
(105, 2, '2024-02-14'),
(106, 2, '2024-07-04'),
(107, 3, '2024-04-19'),
(108, 3, '2024-04-20'),
(109, 4, '2024-04-22');
```

<!-- solution
SELECT m.id AS message_id, ph.plan
FROM messages m
JOIN plan_history ph ON ph.user_id = m.user_id
 AND ph.effective_from = (
   SELECT MAX(p2.effective_from) FROM plan_history p2
   WHERE p2.user_id = m.user_id AND p2.effective_from <= m.sent_on)
ORDER BY m.id;
-->

## Q3. Donations by size band

A charity groups gifts into size bands. Each band in `donation_bands` covers amounts from `min_amount` up to, but not including, `max_amount`. Return every band's `label` and `gift_count`, the number of donations that fall in it. A band with no donations shows 0.

Order: matters, by the band's lower limit.

```sql schema
CREATE TABLE donation_bands (label VARCHAR(20) PRIMARY KEY, min_amount DECIMAL(10,2) NOT NULL, max_amount DECIMAL(10,2) NOT NULL);
CREATE TABLE donations (id INT PRIMARY KEY, donor VARCHAR(30) NOT NULL, amount DECIMAL(10,2) NOT NULL);
INSERT INTO donation_bands VALUES
('Small', 0.00, 50.00),
('Medium', 50.00, 200.00),
('Large', 200.00, 1000.00),
('Major', 1000.00, 100000.00),
('Legacy', 100000.00, 10000000.00);
INSERT INTO donations VALUES
(1, 'Meera', 10.00),
(2, 'Joseph', 49.99),
(3, 'Farid', 50.00),
(4, 'Lena', 120.00),
(5, 'Omar', 199.99),
(6, 'Ines', 200.00),
(7, 'Kofi', 750.00),
(8, 'Tara', 1000.00),
(9, 'Yuki', 5.00);
```

<!-- solution
WITH banded AS (
  SELECT id, CASE WHEN amount < 50 THEN 'Small' WHEN amount < 200 THEN 'Medium'
                  WHEN amount < 1000 THEN 'Large' WHEN amount < 100000 THEN 'Major' ELSE 'Legacy' END AS label
  FROM donations)
SELECT b.label, COUNT(x.id) AS gift_count
FROM donation_bands b LEFT JOIN banded x ON x.label = b.label
GROUP BY b.label, b.min_amount
ORDER BY b.min_amount;
-->

## Q4. Prescriptions filled within a day

For each pharmacy, work out the percentage of its prescriptions that were filled within 24 hours of being received (exactly 24 hours counts). Cancelled prescriptions never needed filling, so they are not part of the figure. Prescriptions not yet filled count as not filled in time. Return `pharmacy_name` and `on_time_pct`, rounded to 1 decimal place. A pharmacy with nothing but cancelled prescriptions is left out.

Order: matters, by `pharmacy_name`.

```sql schema
CREATE TABLE pharmacies (id INT PRIMARY KEY, pharmacy_name VARCHAR(40) NOT NULL);
CREATE TABLE prescriptions (id INT PRIMARY KEY, pharmacy_id INT NOT NULL, received_at DATETIME NOT NULL, filled_at DATETIME NULL, status VARCHAR(12) NOT NULL);
INSERT INTO pharmacies VALUES (1, 'Lakeside Chemist'), (2, 'Old Town Pharmacy'), (3, 'Greenway Rx'), (4, 'Corner Dispensary');
INSERT INTO prescriptions VALUES
(1, 1, '2024-06-01 09:00:00', '2024-06-01 15:00:00', 'filled'),
(2, 1, '2024-06-01 10:00:00', '2024-06-03 10:00:00', 'filled'),
(3, 1, '2024-06-02 08:00:00', NULL, 'pending'),
(4, 1, '2024-06-02 09:30:00', NULL, 'cancelled'),
(5, 2, '2024-06-01 11:00:00', '2024-06-02 11:00:00', 'filled'),
(6, 2, '2024-06-01 12:00:00', '2024-06-01 13:00:00', 'filled'),
(7, 2, '2024-06-03 12:00:00', '2024-06-04 12:01:00', 'filled'),
(8, 3, '2024-06-01 08:00:00', NULL, 'cancelled'),
(9, 3, '2024-06-02 08:00:00', NULL, 'cancelled'),
(10, 4, '2024-06-04 14:00:00', '2024-06-04 18:00:00', 'filled'),
(11, 4, '2024-06-05 14:00:00', '2024-06-05 16:00:00', 'filled');
```

<!-- solution
SELECT p.pharmacy_name,
       ROUND(100 * SUM(r.filled_at IS NOT NULL AND TIMESTAMPDIFF(MINUTE, r.received_at, r.filled_at) <= 1440) / COUNT(*), 1) AS on_time_pct
FROM pharmacies p JOIN prescriptions r ON r.pharmacy_id = p.id
WHERE r.status <> 'cancelled'
GROUP BY p.id, p.pharmacy_name
ORDER BY p.pharmacy_name;
-->

## Q5. Three-day average of billed hours

A law firm logs the hours billed on each matter on the days work happened. For every log entry, return `matter_id`, `work_date`, `billed_hours` and `avg_hours`: the average of that entry's hours and the hours of the up to two previous entries of the same matter, rounded to 2 decimal places. A matter's first entries average over fewer rows.

Order: matters, by `matter_id` and then `work_date`.

```sql schema
CREATE TABLE matter_hours (matter_id INT NOT NULL, work_date DATE NOT NULL, billed_hours DECIMAL(4,1) NOT NULL, PRIMARY KEY (matter_id, work_date));
INSERT INTO matter_hours VALUES
(201, '2024-03-04', 3.0),
(201, '2024-03-05', 6.0),
(201, '2024-03-07', 2.5),
(201, '2024-03-08', 7.0),
(201, '2024-03-11', 1.0),
(202, '2024-03-04', 8.0),
(202, '2024-03-06', 4.0),
(202, '2024-03-07', 5.5),
(203, '2024-03-05', 2.0);
```

<!-- solution
SELECT matter_id, work_date, billed_hours,
       ROUND(AVG(billed_hours) OVER (PARTITION BY matter_id ORDER BY work_date ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS avg_hours
FROM matter_hours
ORDER BY matter_id, work_date;
-->
