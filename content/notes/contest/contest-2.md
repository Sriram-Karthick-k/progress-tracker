# 2. Contest 2: five problems, easy to hard

| # | Problem | Level | Points | Start date | Start time | Status |
|---|---|---|---|---|---|---|
| Q1 | [997 Find the Town Judge](https://leetcode.com/problems/find-the-town-judge/) | Easy | 3 | | | Not started |
| Q2 | [452 Minimum Number of Arrows to Burst Balloons](https://leetcode.com/problems/minimum-number-of-arrows-to-burst-balloons/) | Medium | 4 | | | Not started |
| Q3 | [1584 Min Cost to Connect All Points](https://leetcode.com/problems/min-cost-to-connect-all-points/) | Medium | 5 | | | Not started |
| Q4 | [309 Best Time to Buy and Sell Stock with Cooldown](https://leetcode.com/problems/best-time-to-buy-and-sell-stock-with-cooldown/) | Medium | 6 | | | Not started |
| Q5 | [295 Find Median from Data Stream](https://leetcode.com/problems/find-median-from-data-stream/) | Hard | 8 | | | Not started |

**Contest day: 2026-11-27.** Status values: Not started, In progress, Solved, Failed, Skipped. Time box: 2 hours 30 minutes in total, 26 points. Java, submitted on LeetCode, then the code is pasted for review.

## Q1. Find the Town Judge (Easy, 3 points)

In a town, there are `n` people labelled from `1` to `n`. There is a rumour that one of these people is secretly the town judge. If the town judge exists, then:

1. The town judge trusts nobody.
2. Everybody (except for the town judge) trusts the town judge.
3. There is exactly one person that satisfies properties 1 and 2.

You are given an array `trust`, where `trust[i] = [a, b]` means that the person labelled `a` trusts the person labelled `b`. If a trust relationship does not appear in `trust`, it does not exist.

Return the label of the town judge if the town judge exists and can be identified, or return `-1` otherwise.

```text
Example 1
Input:  n = 2, trust = [[1,2]]
Output: 2

Example 2
Input:  n = 3, trust = [[1,3],[2,3]]
Output: 3

Example 3
Input:  n = 3, trust = [[1,3],[2,3],[3,1]]
Output: -1
```

Constraints: `1 <= n <= 1000`, `0 <= trust.length <= 10000`, `trust[i].length == 2`, all the pairs in `trust` are unique, `a != b`, and `1 <= a, b <= n`.

```java
public int findJudge(int n, int[][] trust)
```

## Q2. Minimum Number of Arrows to Burst Balloons (Medium, 4 points)

There are some spherical balloons taped onto a flat wall that represents the XY-plane. The balloons are given as a 2D integer array `points`, where `points[i] = [xstart, xend]` is a balloon whose horizontal diameter stretches between `xstart` and `xend`. You do not know the exact y-coordinates of the balloons.

Arrows can be shot straight up (in the positive y-direction) from different points along the x-axis. A balloon with `xstart` and `xend` is burst by an arrow shot at `x` if `xstart <= x <= xend`. There is no limit to the number of arrows that can be shot. A shot arrow keeps travelling up forever, bursting every balloon in its path.

Return the minimum number of arrows that must be shot to burst all the balloons.

```text
Example 1
Input:  points = [[10,16],[2,8],[1,6],[7,12]]
Output: 2

Example 2
Input:  points = [[1,2],[3,4],[5,6],[7,8]]
Output: 4

Example 3
Input:  points = [[1,2],[2,3],[3,4],[4,5]]
Output: 2
```

Constraints: `1 <= points.length <= 100000`, `points[i].length == 2`, and `-2^31 <= xstart < xend <= 2^31 - 1`.

```java
public int findMinArrowShots(int[][] points)
```

## Q3. Min Cost to Connect All Points (Medium, 5 points)

You are given an array `points` of integer coordinates of some points on a 2D plane, where `points[i] = [xi, yi]`.

The cost of connecting two points `[xi, yi]` and `[xj, yj]` is their Manhattan distance, `|xi - xj| + |yi - yj|`.

Return the minimum cost to make all points connected. All points are connected if there is exactly one simple path between any two points.

```text
Example 1
Input:  points = [[0,0],[2,2],[3,10],[5,2],[7,0]]
Output: 20

Example 2
Input:  points = [[3,12],[-2,5],[-4,1]]
Output: 18
```

Constraints: `1 <= points.length <= 1000`, `-1000000 <= xi, yi <= 1000000`, and all pairs `(xi, yi)` are distinct.

```java
public int minCostConnectPoints(int[][] points)
```

## Q4. Best Time to Buy and Sell Stock with Cooldown (Medium, 6 points)

You are given an array `prices`, where `prices[i]` is the price of a given stock on day `i`.

Find the maximum profit you can achieve. You may complete as many transactions as you like (buy one and sell one share of the stock, repeatedly), with these restrictions:

- After you sell your stock, you cannot buy stock on the next day (a cooldown of one day).
- You may not hold more than one share at a time: you must sell the stock before you buy again.

```text
Example 1
Input:  prices = [1,2,3,0,2]
Output: 3
Explanation: transactions = [buy, sell, cooldown, buy, sell]

Example 2
Input:  prices = [1]
Output: 0
```

Constraints: `1 <= prices.length <= 5000`, `0 <= prices[i] <= 1000`.

```java
public int maxProfit(int[] prices)
```

## Q5. Find Median from Data Stream (Hard, 8 points)

The median is the middle value in an ordered list of integers. If the size of the list is even, there is no middle value, and the median is the mean of the two middle values.

- For `arr = [2,3,4]`, the median is `3`.
- For `arr = [2,3]`, the median is `(2 + 3) / 2 = 2.5`.

Implement the `MedianFinder` class:

- `MedianFinder()` initialises the object.
- `void addNum(int num)` adds the integer `num` from the data stream to the data structure.
- `double findMedian()` returns the median of all elements so far. Answers within `10^-5` of the actual answer are accepted.

```text
Example 1
Input:
["MedianFinder", "addNum", "addNum", "findMedian", "addNum", "findMedian"]
[[], [1], [2], [], [3], []]

Output:
[null, null, null, 1.5, null, 2.0]

Explanation:
MedianFinder medianFinder = new MedianFinder();
medianFinder.addNum(1);    // arr = [1]
medianFinder.addNum(2);    // arr = [1, 2]
medianFinder.findMedian(); // return 1.5
medianFinder.addNum(3);    // arr = [1, 2, 3]
medianFinder.findMedian(); // return 2.0
```

Constraints: `-100000 <= num <= 100000`, there is at least one element before each call of `findMedian`, and there are at most `50000` calls in total to `addNum` and `findMedian`.

```java
class MedianFinder {
    public MedianFinder()
    public void addNum(int num)
    public double findMedian()
}
```
