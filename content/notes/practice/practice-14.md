# 14. Practice 14: HLD, four design problems, up to medium

| # | Task | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | Live bus arrival boards | Easy | 3 | | | Not started |
| Q2 | Prescription refill reminders for a pharmacy chain | Medium | 4 | | | Not started |
| Q3 | Greenhouse sensor monitoring for farms | Medium | 5 | | | Not started |
| Q4 | Online auction for rare books | Medium | 6 | | | Not started |

**Practice day: 2026-12-19.** Time box: 3 hours in total, 18 points.

## Q1. Live bus arrival boards

A city transit agency runs 400 bus routes with 6,000 vehicles. Each bus reports its GPS position every 10 seconds. Riders look at a mobile app, and at screens on 3,000 bus stops, to see when the next buses will arrive.

- About 2 million riders open the app each day, and a rider usually looks at one or two stops.
- The arrival estimate for a stop should be no more than 30 seconds old.
- The app must still show something when a bus stops reporting.
- A stop screen shows the next five arrivals for that stop.
- The agency also publishes a schedule that changes a few times a year.

What to produce: requirements and numbers (estimate the traffic yourself), the API, the data model, the architecture on the whiteboard, and the main trade-offs.

<!-- rubric
Requirements: read heavy, freshness of about 30 s, availability over strict consistency. Numbers: 6000 buses / 10 s = 600 writes/s; 2M riders/day, peak maybe 500-1000 reads/s; a position record is under 100 bytes, so raw data is small (about 5 GB/day if kept).
API: GET stop arrivals (stop id, limit), GET route vehicles, internal ingest of vehicle positions (vehicle id, route, lat/lon, timestamp). Pagination is not needed; versioned and cacheable.
Data model: static schedule data (routes, stops, trips, stop times) in a relational store; latest position per vehicle in a key-value store; history in cheap append storage for analytics.
Flow: bus -> ingest gateway -> stream -> arrival estimator (position + route shape + schedule gives ETA per upcoming stop) -> per-stop arrival lists in a cache -> API / push to boards. Short TTL cache or CDN in front of reads; the same stop is read by many riders, so hit rate is high.
Scale and failure: partition the stream by route or vehicle; estimator is stateless apart from the latest positions; if a bus goes silent, fall back to the schedule and mark the estimate as scheduled, not live; stale-data flag after a timeout. Stop screens can poll or use long-lived connections.
Bottlenecks: rush-hour read spikes (cache and CDN), hot stops at stations, bad GPS (smooth and snap to the route shape).
Trade-offs: push vs poll, precomputing arrivals for all stops vs computing on read, accuracy vs cost of the model.
Mistakes: writing every GPS ping to the main relational database; computing ETAs on every read; no fallback when a bus is silent; ignoring schedule changes.
Follow-ups: how do you handle a detour or a cancelled trip; how do you support 10 times more buses; how do you add service alerts to boards.
-->

## Q2. Prescription refill reminders for a pharmacy chain

A pharmacy chain has 1,500 stores and 12 million customers with ongoing prescriptions. Each prescription has a refill date, and the customer should be reminded a few days before it by text message or app notification.

- Customers choose a channel and a quiet-hours window in their own time zone.
- A reminder must be sent once per refill, not twice and not forgotten, even when a system part fails during the run.
- When a customer refills early, or the doctor cancels the prescription, the pending reminder must not be sent.
- Pharmacy staff can see whether a reminder was sent, delivered or failed.
- Health data is private, and messages must not leak medicine names to other people.

What to produce: requirements and numbers (estimate them yourself), the API, the data model, the architecture on the whiteboard, and the main trade-offs.

<!-- rubric
Requirements: scheduled delivery at a future time, exactly-once effect (at-least-once delivery with idempotency), cancellation, per-user time zone and quiet hours, delivery status, privacy.
Numbers: 12M customers, perhaps 2 prescriptions each = 24M active, a refill every 30 days gives about 0.8M reminders/day on average, peaks at morning hours (maybe 100-300 per second); tiny by write volume, so the difficulty is correctness, not throughput.
API: create/update/cancel a reminder for a prescription (idempotent by prescription + refill cycle), set preferences, get reminder status for staff; internal callbacks from SMS and push providers for delivery receipts.
Data model: reminder (id, prescription id, cycle, due time in UTC, state: scheduled/sent/delivered/failed/cancelled, attempts, idempotency key); preferences (channel, quiet hours, time zone); index on due time and state so the due-scan is cheap. Rows are shard-able by customer id.
Architecture: event from the prescription system creates or cancels reminders; a scheduler scans the due window (or a delay queue / timer wheel) and enqueues jobs; workers check state again just before sending (cancelled, early refill), apply quiet hours by moving the send time, call the provider, record state; retries with backoff and a dead-letter path; provider fallback (SMS to push or the reverse).
Failure: a worker dies after sending but before recording gives a duplicate, so use a provider idempotency key and a state transition guarded by a conditional update; leases on claimed jobs; a catch-up scan for missed windows after an outage.
Privacy: generic message text with no medicine name, encryption at rest, access control and audit log for staff, retention limits, opt-out handling.
Trade-offs: polling the database vs a delay queue; sending early vs late when quiet hours collide; strict dedupe vs simplicity.
Mistakes: one giant cron job at midnight UTC; no re-check before sending; storing times without time zone; putting drug names in the SMS.
Follow-ups: how to throttle against provider rate limits; how to add a second reminder if the first is not acted on; how to handle a customer with two phone numbers.
-->

## Q3. Greenhouse sensor monitoring for farms

A farm-technology company installs sensors in greenhouses: temperature, humidity, soil moisture and light. There are 20,000 greenhouses with about 40 sensors each, and every sensor reports once a minute. Over a cellular link, a sensor may be offline for hours and then send all its buffered readings at once.

- Farmers see live values and charts for the last day, month and year for a greenhouse.
- A farmer sets rules such as "soil moisture below 20% for 10 minutes", and gets an alert within a couple of minutes.
- Readings can arrive late and out of order.
- Data is kept for five years, but old data is looked at rarely.
- A farmer must only see their own greenhouses.

What to produce: requirements and numbers (estimate them yourself, including the storage), the API, the data model, the architecture on the whiteboard, and the main trade-offs.

<!-- rubric
Requirements: high-volume time-series writes, late and out of order data, near-real-time alerts, fast charts over different ranges, long retention, tenant isolation.
Numbers: 20,000 x 40 = 800k sensors, one reading per minute = about 13,000 writes/s on average, with bursts when offline buffers flush (maybe 3-5x). A reading is about 50-100 bytes, so about 1 GB/day raw ingest per 10M readings; 1.15 billion readings/day is about 60-100 GB/day raw, tens of TB per year before compression and downsampling.
API: ingest endpoint or device protocol with batches (sensor id, timestamp, value, sequence), query readings (greenhouse, metric, range, resolution), CRUD for alert rules, list alerts. Auth for devices (per-device credentials) and for users.
Data model: a time-series store partitioned by sensor and time; metadata (farms, greenhouses, sensors, rules) in a relational store; rollups (1 min raw, 1 h, 1 day) for long ranges; cold storage for years old data.
Architecture: device gateway -> durable log -> consumers: (a) writer into the time-series store, (b) rule evaluator with per-sensor windowed state, (c) rollup jobs; query service picks raw vs rollup by range; cache for the latest value per sensor.
Late data: event time vs arrival time, a watermark or grace period for alerts, idempotent writes keyed by sensor + timestamp, late data updates rollups by recompute of the affected bucket. Alerts use the event time but do not fire for readings older than a limit.
Failure and scale: partition the log by sensor id, back-pressure on bursts, replicate the store, dedupe on retry; alert evaluator state recoverable from the log; alert de-duplication and a re-notify policy.
Trade-offs: purpose-built time-series store vs a general database; downsampling loses detail; evaluating alerts in a stream vs by polling queries.
Mistakes: one row per reading in a plain relational table with no partitioning; running chart queries over raw data for a year; alerts based on arrival time; no per-tenant filter in the query layer.
Follow-ups: a sensor with a wrong clock; adding a new metric type; how to backfill after a bug in the rollup job.
-->

## Q4. Online auction for rare books

A marketplace for collectors lists rare books for auction. There are 50,000 live auctions at any time, and most of them are quiet. A few popular ones get hundreds of bids in the last minute. Each auction has an end time and a current highest bid.

- Bidders see the current highest bid and are told when they are outbid.
- A bid is accepted only if it is higher than the current highest bid by the minimum step.
- A bid placed in the last 30 seconds extends the auction by another 30 seconds.
- The winner is decided exactly once, at the end, and nobody may be charged twice.
- Sellers and bidders must be able to look at the full bid history of an auction.

What to produce: requirements and numbers (estimate them yourself), the API, the data model, the architecture on the whiteboard, and the main trade-offs.

<!-- rubric
Requirements: correctness of the highest bid under concurrency (strong consistency per auction), low latency live updates, exactly-once settlement, auditable history, hot-auction handling.
Numbers: 50k live auctions; average bid rate small (say 100 per second overall), but a hot auction may get 500 bids/s near the end; viewers far more than bidders (maybe 100k watching at once), so reads and pushes dominate.
API: place bid (auction id, amount, idempotency key), get auction (current bid, end time), watch updates (WebSocket or server-sent events), bid history (paginated), create auction. Responses give a clear reason for rejection (too low, ended, outbid).
Data model: auction (id, seller, start, end time, current highest bid, bidder, version), bids append-only (auction id, bidder, amount, time, sequence), payment authorization and settlement record keyed by auction id. Relational with row-level transaction per auction, or a single-writer-per-auction design.
Architecture: bid service routes all bids of one auction to one owner (partition by auction id) so they are serialized, and uses a conditional update or compare-and-set on the version; accepted bids are written to the log, then fanned out to watchers via a pub/sub gateway; end-of-auction timer service (with the extension rule) closes the auction; settlement worker is idempotent (unique constraint on auction id) and charges the winner once.
Failure and scale: the owner node crashes, so bids are persisted before the ack and ownership moves with a lease; clock source is the server, never the client; read replicas and caches for the viewing load, with a short delay accepted; fan-out throttled for hot auctions (batch updates to the viewers every few hundred milliseconds).
Trade-offs: strict serialization per auction vs throughput; optimistic locking retries under heavy contention vs a queue; push vs poll for viewers.
Mistakes: read-then-write without a lock or version check; trusting the client time; closing the auction with a cron that can run on two nodes; one global lock.
Follow-ups: a bidder's payment method fails at settlement; proxy (maximum) bidding; how to detect shill bidding.
-->
