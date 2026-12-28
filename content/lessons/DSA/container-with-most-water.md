Two walls hold water only up to the shorter one, so the widest pair is a good start and the only way to improve it is to move the shorter wall.

> [!TIP]
> - **Area = min(left, right) × distance**: the shorter wall sets the water level and the gap sets the width.
> - Start with **one pointer at each end** (the widest container) and always **move the shorter wall inward**, because moving the taller one can only shrink the area.
> - Keep the **best area seen** until the pointers meet: **O(n) time, O(1) space**. For the example walls the best is **49**.

## Container with most water at a glance

```mermaid
mindmap
  root((Most water))
    Area
      Shorter wall is the level
      Gap is the width
      Pair of walls
    Two pointers
      Start at both ends
      Move the shorter wall
      Stop when they meet
    Cost
      Brute force is quadratic
      One pass is O of n
      No extra memory
```

The three branches are the three questions: what is being measured, how the pointers move, what it costs.

## The big picture

```mermaid
flowchart TD
    A[Walls array]:::app --> B["Pointers at both ends"]:::app
    B --> C["Area = level × gap"]:::app
    C --> D[(Best so far)]:::store
    C --> E{Which wall is shorter?}:::warn
    E -->|"move it inward"| B
    E -->|"pointers meet"| F[Answer: best area]:::good
    classDef app   fill:#e0e7ff,stroke:#6366f1,color:#1e1b4b
    classDef store fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn  fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good  fill:#dcfce7,stroke:#16a34a,color:#14532d
```

The loop is: measure, remember the best, move the shorter wall, repeat until the pointers meet.

Each number in the array is the **height of a wall**. Any two walls hold water up to the shorter one, across the gap between them. We want the pair that holds the most. Checking every pair works but takes **quadratic time**, so we use two pointers instead.

The example used throughout (indices 0 to 8):

| Index | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| Height | 1 | 8 | 6 | 2 | 5 | 4 | 8 | 3 | 7 |

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant L as Left pointer
    participant R as Right pointer
    participant B as Best area
    L->>R: Compare the two walls
    R-->>B: Area = shorter wall × gap
    B->>B: Keep the larger value
    L->>L: Left is shorter, step right
    R->>R: Right is shorter, step left
```

Only one pointer moves per step, and it is always the one on the shorter wall.

1. Put `left` at index 0 and `right` at the last index.
2. Compute the area: the shorter of the two walls times `right - left`.
3. If it beats the best, store it.
4. Move the pointer on the shorter wall one step inward (with equal walls, either one).
5. Stop when the pointers meet and return the best.

## The area of one container

The water rises only to the **shorter wall**; the width is the distance between the two indices.

$$\text{area} = \min(h_{left}, h_{right}) \times (right - left)$$

Starting container: the walls are 1 and 7, so the level is 1. The gap is 8, so $1 \times 8 = 8$. That is the first best.

## Why we move the shorter wall

```mermaid
flowchart TD
    S["Shorter wall caps the level"]:::warn --> T["Move the taller wall"]:::bad
    S --> U["Move the shorter wall"]:::good
    T --> T1["Level stays capped or drops"]:::bad
    T --> T2["Gap shrinks"]:::bad
    T1 --> T3["Area cannot improve"]:::bad
    T2 --> T3
    U --> U1["Level might rise"]:::good
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef bad  fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
```

Moving the taller wall never helps, because the short wall still caps the level while the gap only shrinks.

In the first container the left wall is 1 and the right wall is 7. Moving the right pointer inward leaves the level at 1 or lower and makes the gap smaller. The only move that can improve things is to **move the shorter wall**.

> [!IMPORTANT]
> **Always move the pointer on the shorter wall.** Every container you skip by doing so is one that the shorter wall caps, so it could not beat the best you already have.

## Walking the example

| Step | Walls (left, right) | Level | Gap | Area | Best |
|---|---|---|---|---|---|
| 1 | 1 and 7 | 1 | 8 | 8 | 8 |
| 2 | 8 and 7 | 7 | 7 | 49 | **49** |
| 3 | 8 and 3 | 3 | 6 | 18 | 49 |
| 4 | 8 and 8 | 8 | 5 | 40 | 49 |
| 5 | 8 and 4 | 4 | 4 | 16 | 49 |
| 6 | 8 and 5 | 5 | 3 | 15 | 49 |
| 7 | 8 and 2 | 2 | 2 | 4 | 49 |
| 8 | 8 and 6 | 6 | 1 | 6 | 49 |

The best jumps to 49 at step 2 and nothing after it beats it.

Step by step:

- **Step 1**: left 1 is shorter, so the left pointer steps in.
- **Step 2**: walls 8 and 7, new best 49. Now the right wall is shorter, so the right pointer moves.
- **Steps 3 and 4**: the right wall is still the shorter one (3, then it ties at 8 and 8). With equal walls either side may move, and we move the right one.
- **Steps 5 to 8**: the right pointer keeps stepping in, and no area beats 49. Then the pointers meet.

The best container is the wall of height 8 at index 1 and the wall of height 7 at index 8. It holds **49**.

## Which pointer moves

```mermaid
flowchart TD
    Q{Left wall shorter?}:::warn -->|yes| L[Move left pointer in]:::good
    Q -->|no| E{Walls equal?}:::warn
    E -->|yes| R1["Either one, pick right"]:::good
    E -->|no| R2[Move right pointer in]:::good
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
```

A tie is harmless: the walls are equal, so either choice is allowed.

## The code

```python
def max_area(h):
    left, right = 0, len(h) - 1
    best = 0
    while left < right:
        area = min(h[left], h[right]) * (right - left)
        best = max(best, area)
        if h[left] < h[right]:
            left += 1
        else:
            right -= 1
    return best

print(max_area([1, 8, 6, 2, 5, 4, 8, 3, 7]))  # 49
```

## Complexity

| Approach | Time | Space | Idea |
|---|---|---|---|
| Check every pair | $O(n^2)$ | $O(1)$ | Try all pairs of walls |
| Two pointers | $O(n)$ | $O(1)$ | Move the shorter wall |

Every step moves one pointer inward, so there are fewer than $n$ steps. That gives $O(n)$ time. Only a few variables are kept, so space is $O(1)$.

## Pitfalls

> [!WARNING]
> **Never move the taller wall.** The shorter wall still caps the level and the gap shrinks, so that move can only lose area.

> [!WARNING]
> **Use the shorter wall for the height, not the taller.** Water above the shorter wall spills over, so `max` instead of `min` overstates the area.

> [!WARNING]
> **Keep the best, not the last.** The area can go down after a good container (49 then 18), so compare every step against the stored best.

| Symptom | Fix |
|---|---|
| Answer too large | The height uses `max`; use `min` |
| Answer too small, stuck at 8 | The taller wall is being moved; move the shorter |
| Returns the last area | Update `best` with `max` at every step |
| Loop never ends | Each step must move exactly one pointer inward |

## Interview questions

<details>
<summary>An array of 100,000 walls times out with a check of every pair. What do you change, and what is the new cost?</summary>

Checking every pair is quadratic, about $100{,}000^2 = 10^{10}$ pairs. Put one pointer at each end and move only the one on the shorter wall, keeping the best area. That is fewer than 100,000 steps, $O(n)$ time and $O(1)$ space.
</details>

<details>
<summary>The walls are 1 and 7 and the gap is 8. Why can you drop every container that keeps the 1-wall?</summary>

The 1-wall caps the level at 1, so any container with it holds at most $1 \times$ gap, and the gap is already largest at 8. Moving the left pointer past it discards only containers that cannot beat 8. That is why the shorter wall is the one to move.
</details>

<details>
<summary>Two walls are both 8 and the pointers are 5 apart. Which pointer moves, and does it matter?</summary>

The area there is $8 \times 5 = 40$. With equal walls either side can move, and the lesson moves the right one. It does not change the result, because the container is capped by 8 on both sides.
</details>

<details>
<summary>Your code returns 40 instead of 49 on the example. What is the likely bug?</summary>

It probably skipped the container of walls 8 and 7, which holds $7 \times 7 = 49$. This happens when the pointer moves are wrong, for example moving the right pointer first from walls 1 and 7. The left wall is the shorter, so it must step in first.
</details>

<details>
<summary>Why does the loop stop when the pointers meet, and how many steps are there at most?</summary>

A container needs two different walls, and at a meeting point there is only one. Each step moves one pointer inward, so the pointers meet after fewer than $n$ steps. That is the $O(n)$ bound.
</details>

## Key takeaways

| Remember | Because |
|---|---|
| Area = shorter wall × gap | Water spills over the shorter wall |
| Start at both ends | It is the widest container, so every later one is narrower |
| Move the shorter wall | Moving the taller one only shrinks the gap |
| Keep the best area seen | Areas rise and fall, here 8, 49, 18, 40 |
| Stop when pointers meet | No pair is left to check; the best here is 49 |
| $O(n)$ time, $O(1)$ space | One pass, fewer than $n$ steps, a few variables |
