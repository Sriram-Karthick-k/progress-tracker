import { test } from "node:test";
import assert from "node:assert/strict";
import { ensureEngineReady, type EngineDeps, type EngineState, type EngineStatus } from "../../lib/practice/mysqlEngine";
import { checkFailures, discardMessage } from "../../lib/claude/claudeJob";

// A fake docker whose state follows a script, one entry per look, and a clock that only moves when it sleeps.
function fake(script: EngineState[], woke: (string | null)[] = []) {
  let i = 0;
  let t = 0;
  const calls = { wake: 0, start: 0, sleeps: 0 };
  const status = async (): Promise<EngineStatus> => ({ state: script[Math.min(i++, script.length - 1)], detail: "" });
  const deps: EngineDeps = {
    status,
    start: async () => (calls.start++, { state: "starting", detail: "" }),
    wake: async () => (calls.wake++, woke.shift() ?? null),
    sleep: async (ms) => void ((t += ms), calls.sleeps++),
    now: () => t,
  };
  return { deps, calls, steps: [] as string[] };
}

test("Docker off, then the container stopped, then starting: it wakes, starts, waits and ends ready", async () => {
  const f = fake(["engine-off", "engine-off", "stopped", "starting", "ready"], ["Rancher Desktop"]);
  const st = await ensureEngineReady({ maxMs: 600_000, onStep: (l) => f.steps.push(l), pollMs: 1000 }, f.deps);
  assert.equal(st.state, "ready");
  assert.deepEqual(f.steps, ["Docker is not running, starting Rancher Desktop (about a minute)", "Waiting for Docker to start", "Starting MySQL", "Waiting for MySQL to be ready"]);
  assert.equal(f.calls.start, 1, "the container is started once");
});

test("it says nothing and waits for nothing when MySQL is already up", async () => {
  const f = fake(["ready"]);
  const st = await ensureEngineReady({ maxMs: 1000, onStep: (l) => f.steps.push(l) }, f.deps);
  assert.equal(st.state, "ready");
  assert.deepEqual(f.steps, []);
  assert.equal(f.calls.sleeps, 0);
});

test("a PC with no docker program is reported at once, not waited on", async () => {
  const f = fake(["no-docker"]);
  const st = await ensureEngineReady({ maxMs: 600_000 }, f.deps);
  assert.equal(st.state, "no-docker");
  assert.equal(f.calls.sleeps, 0);
  assert.equal(f.calls.wake, 0);
});

test("when Docker never comes up it gives up at the deadline with the last state", async () => {
  const f = fake(["engine-off"]);
  const st = await ensureEngineReady({ maxMs: 30_000, pollMs: 3000 }, f.deps);
  assert.equal(st.state, "engine-off");
  assert.ok(f.calls.sleeps >= 9 && f.calls.sleeps <= 11, `it polled ${f.calls.sleeps} times, about once per 3 seconds`);
});

test("it stops waiting when the job was stopped", async () => {
  const f = fake(["engine-off"]);
  let polls = 0;
  const st = await ensureEngineReady({ maxMs: 600_000, shouldStop: () => ++polls > 2 }, f.deps);
  assert.equal(st.state, "engine-off");
  assert.ok(f.calls.sleeps <= 3);
});

test("the FAIL lines of a check are picked out, shortened and capped", () => {
  const out = ["PASS  title says Practice 6", "FAIL  Q3: the reference query returns no rows. Change the data so there is something to find", "WARN  Q4: no hint", "FAIL  MySQL is not available,   so the tasks could not be run: Docker is installed but its engine is not running.", "FAIL  c", "FAIL  d", "", "NOT READY: 1 passed, 1 warnings, 4 failed."].join("\n");
  const f = checkFailures(out);
  assert.equal(f.length, 3);
  assert.match(f[0], /^Q3: the reference query returns no rows/);
  assert.match(f[1], /^MySQL is not available, so the tasks/, "runs of spaces are folded");
  assert.deepEqual(checkFailures("READY: 9 passed, 0 warnings, 0 failed."), []);
  assert.ok(checkFailures("FAIL  " + "x".repeat(400))[0].length <= 160);
});

test("a discarded session says why: time, spending, a check that never ran, or the failed checks", () => {
  assert.match(discardMessage({ lastCheck: "NOT READY", stopReason: "Claude ran out of time (20 minutes) before the session passed its checks.", failures: [] }), /^Claude ran out of time \(20 minutes\).* discarded\. Try again\.$/);
  assert.match(discardMessage({ lastCheck: null, stopReason: null, failures: [] }), /never ran its checks/);
  assert.equal(discardMessage({ lastCheck: "NOT READY", stopReason: null, failures: [] }), "The session did not pass its checks, so it was discarded. Try again.");
  assert.equal(
    discardMessage({ lastCheck: "NOT READY", stopReason: null, failures: ["Q3: the reference query returns no rows", "Q5: two tasks have the same title"] }),
    "The session did not pass its checks (Q3: the reference query returns no rows; Q5: two tasks have the same title), so it was discarded. Try again.",
  );
});
