import { test } from "node:test";
import assert from "node:assert/strict";
import { pageNumbers } from "../../components/ui/pageNumbers";

test("a few pages are all shown", () => {
  assert.deepEqual(pageNumbers(1, 1), [1]);
  assert.deepEqual(pageNumbers(3, 7), [1, 2, 3, 4, 5, 6, 7]);
});

test("many pages: first, last and the neighbours of the current page", () => {
  assert.deepEqual(pageNumbers(1, 20), [1, 2, "…", 20]);
  assert.deepEqual(pageNumbers(2, 20), [1, 2, 3, "…", 20]);
  assert.deepEqual(pageNumbers(10, 20), [1, "…", 9, 10, 11, "…", 20]);
  assert.deepEqual(pageNumbers(19, 20), [1, "…", 18, 19, 20]);
  assert.deepEqual(pageNumbers(20, 20), [1, "…", 19, 20]);
});

test("the current page is always in the list and nothing repeats", () => {
  for (let count = 1; count <= 40; count++) {
    for (let page = 1; page <= count; page++) {
      const nums = pageNumbers(page, count).filter((n): n is number => n !== "…");
      assert.ok(nums.includes(page), `page ${page}/${count}`);
      assert.equal(new Set(nums).size, nums.length);
      assert.deepEqual([...nums].sort((a, b) => a - b), nums);
    }
  }
});
