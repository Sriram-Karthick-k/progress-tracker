import { test } from "node:test";
import assert from "node:assert/strict";
import { compareGrids, type Grid } from "../../lib/practice/mysqlEngine";

const grid = (rows: string[][]): Grid => ({ columns: ["name", "hired_on"], rows, truncated: false });
const want = grid([["Gopal", "2024-03-01"], ["Hana", "2024-04-15"], ["Ivan", "2024-04-15"], ["Jaya", "2024-05-31"]]);

test("the right rows in the right order pass", () => {
  assert.equal(compareGrids(want, want, true).ok, true);
});

test("a query that returns more rows than expected is wrong, not a crash, when the order matters", () => {
  const got = grid([...want.rows, ["Kiran", "2024-06-01"]]); // hired_on <= '2024-06-01' lets one extra row in
  const v = compareGrids(got, want, true);
  assert.equal(v.ok, false);
  assert.deepEqual(v.extra, [["Kiran", "2024-06-01"]]);
  assert.match(v.message, /4 of 4 expected rows match, and 1 row should not be there/);
});

test("fewer rows than expected, and the same rows in another order, are told apart", () => {
  assert.deepEqual(compareGrids(grid(want.rows.slice(0, 3)), want, true).missing, [["Jaya", "2024-05-31"]]);
  const swapped = grid([want.rows[1], want.rows[0], want.rows[2], want.rows[3]]);
  assert.match(compareGrids(swapped, want, true).message, /wrong order/);
  assert.equal(compareGrids(swapped, want, false).ok, true);
});
