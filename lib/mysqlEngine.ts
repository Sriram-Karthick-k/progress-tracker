// Server-only: runs practice queries against a real MySQL 8.4 that lives in a Docker container.
// No npm dependency and no network port: every query goes through `docker exec ... mysql`, so nothing is
// exposed. Each task gets its own throwaway database (ip_s<session>_q<k>), loaded from the task's schema.
// Your query runs as a user that can only SELECT from those databases, with a 5 second limit.
//
// Self-contained on purpose (no imports of our own files): scripts/practice-tools.mjs loads this file
// directly with Node's TypeScript support, which only works for files that import nothing relative.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";

export const CONTAINER = "interview-prep-mysql";
const IMAGE = "mysql:8.4";
const ROOT_PW = "prep-root";
const USER = "practice";
const USER_PW = "practice";
const MAX_OUT = 4_000_000; // bytes of output we keep from one query

export type EngineState = "no-docker" | "engine-off" | "absent" | "stopped" | "starting" | "ready";
export type EngineStatus = { state: EngineState; detail: string };
export type Grid = { columns: string[]; rows: string[][]; truncated: boolean };
export type Verdict = { ok: boolean; message: string; missing: string[][]; extra: string[][]; namesDiffer: boolean };
export type RunOutcome = { result: Grid | null; expected: Grid | null; verdict: Verdict | null; error: string | null; ms: number; engine: EngineState };
export type TablePreview = { name: string; columns: { name: string; type: string }[]; rows: string[][]; total: number };

type G = { starting: boolean; inited: boolean; loaded: Map<string, string>; expected: Map<string, Grid>; wokeAt?: number };
const g = ((globalThis as unknown as { __mysqlEngine?: G }).__mysqlEngine ??= { starting: false, inited: false, loaded: new Map(), expected: new Map(), wokeAt: 0 });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);

/* ------------------------------ running docker ------------------------------ */

type Run = { code: number | null; stdout: string; stderr: string; timedOut: boolean; missing: boolean };

function docker(args: string[], opts: { input?: string; timeoutMs?: number } = {}): Promise<Run> {
  return new Promise((resolve) => {
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let timedOut = false;
    let done = false;
    const finish = (r: Partial<Run>) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code: null, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), timedOut, missing: false, ...r });
    };
    const child = spawn("docker", args, { windowsHide: true });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, opts.timeoutMs ?? 20_000);
    child.stdout.on("data", (d: Buffer) => {
      if (size < MAX_OUT) {
        out.push(d);
        size += d.length;
      }
    });
    child.stderr.on("data", (d: Buffer) => err.length < 200 && err.push(d));
    child.on("error", (e: NodeJS.ErrnoException) => finish({ missing: e.code === "ENOENT", stderr: String(e.message) }));
    child.on("close", (code) => finish({ code }));
    if (opts.input !== undefined) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}

function mysql(user: "root" | "practice", sql: string, db?: string, timeoutMs = 20_000) {
  const pw = user === "root" ? ROOT_PW : USER_PW;
  const args = ["exec", "-i", "-e", `MYSQL_PWD=${pw}`, CONTAINER, "mysql", `-u${user === "root" ? "root" : USER}`, "--batch", "--default-character-set=utf8mb4"];
  if (db) args.push("-D", db);
  return docker(args, { input: sql, timeoutMs });
}

/** mysql prints "ERROR 1054 (42S22) at line 1: Unknown column ..." : keep just the message. */
function mysqlError(r: Run): string {
  const text = (r.stderr || "").split("\n").map((l) => l.trim()).filter((l) => l && !/using a password/i.test(l));
  const e = text.find((l) => /^ERROR\b/.test(l)) ?? text[0] ?? "";
  if (r.timedOut) return "The query took too long (limit 5 seconds).";
  return e.replace(/^ERROR\s+(\d+)\s*(\([^)]*\))?\s*(at line \d+)?:?\s*/i, (_m, code) => `[${code}] `).trim() || "The query failed.";
}

/* ---------------------------------- engine ---------------------------------- */

export async function engineStatus(): Promise<EngineStatus> {
  const info = await docker(["info", "--format", "{{.ServerVersion}}"], { timeoutMs: 8000 });
  if (info.missing) return { state: "no-docker", detail: "The docker command was not found on this PC." };
  // A VM that is waking up (after the PC slept) answers the first call slowly. That is not "off": wait, do not start anything.
  if (info.timedOut) return { state: "starting", detail: "Docker is waking up…" };
  if (info.code !== 0 || !info.stdout.trim()) return { state: "engine-off", detail: "Docker is installed but its engine is not running. Start Rancher Desktop (or Docker Desktop), wait until it says it is running, then try again. Creating a MySQL session starts it for you." };
  const insp = await docker(["inspect", "-f", "{{.State.Running}}", CONTAINER], { timeoutMs: 8000 });
  if (insp.code !== 0) return g.starting ? { state: "starting", detail: "Creating the MySQL container…" } : { state: "absent", detail: "MySQL is not started yet." };
  if (insp.stdout.trim() !== "true") return g.starting ? { state: "starting", detail: "Starting MySQL…" } : { state: "stopped", detail: "The MySQL container is stopped." };
  const ping = await mysql("root", "SELECT 1;", undefined, 6000);
  return ping.code === 0 ? { state: "ready", detail: "MySQL 8.4 is running." } : { state: "starting", detail: "MySQL is starting up (the first start takes about 30 seconds)…" };
}

/** Creates or starts the container in the background and returns at once; poll engineStatus() for "ready". */
export async function startEngine(): Promise<EngineStatus> {
  const st = await engineStatus();
  if (st.state !== "absent" && st.state !== "stopped") return st;
  g.starting = true;
  const args = st.state === "stopped" ? ["start", CONTAINER] : ["run", "-d", "--name", CONTAINER, "-e", `MYSQL_ROOT_PASSWORD=${ROOT_PW}`, IMAGE];
  void docker(args, { timeoutMs: 10 * 60_000 })
    .then(async () => {
      for (let i = 0; i < 80; i++) {
        if ((await mysql("root", "SELECT 1;", undefined, 5000)).code === 0) break;
        await sleep(1500);
      }
    })
    .finally(() => {
      g.starting = false;
    });
  return { state: "starting", detail: "Starting MySQL…" };
}

/* ------------------------- Docker itself asleep or off ------------------------- */
// The container program (Rancher Desktop or Docker Desktop) is often not running: after a restart, after the PC slept, or
// when it was closed. Everything above then fails with "engine off". Before MySQL is needed it is woken up here, so a
// practice session is not made (and thrown away) while there is nothing to run its tasks on.

const RDCTL_WINDOWS = "C:\\Program Files\\Rancher Desktop\\resources\\resources\\win32\\bin\\rdctl.exe";
const DOCKER_DESKTOP_WINDOWS = "C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe";
const WAKE_AGAIN_AFTER_MS = 5 * 60_000;

function exec(cmd: string, args: string[], timeoutMs = 8000): Promise<{ code: number | null; stdout: string; missing: boolean }> {
  return new Promise((resolve) => {
    let out = "";
    let done = false;
    const finish = (r: { code: number | null; missing: boolean }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ stdout: out, ...r });
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return resolve({ code: null, stdout: "", missing: true });
    }
    const timer = setTimeout(() => {
      child.kill();
      finish({ code: null, missing: false });
    }, timeoutMs);
    child.stdout?.on("data", (d: Buffer) => (out += d.toString("utf8")));
    child.on("error", (e: NodeJS.ErrnoException) => finish({ code: null, missing: e.code === "ENOENT" }));
    child.on("close", (code) => finish({ code, missing: false }));
  });
}

function launch(exe: string, args: string[]): boolean {
  try {
    const child = spawn(exe, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => undefined);
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts the program that runs containers when its engine is off. Returns its name, or null when there was nothing to
 * start or it was started a moment ago (it takes a minute or two to come up; start it once, then wait).
 */
export async function wakeEngine(): Promise<string | null> {
  if (g.wokeAt && Date.now() - g.wokeAt < WAKE_AGAIN_AFTER_MS) return null;
  for (const rdctl of ["rdctl", RDCTL_WINDOWS]) {
    if (rdctl !== "rdctl" && !fs.existsSync(rdctl)) continue;
    const state = await exec(rdctl, ["api", "/v1/backend_state"]);
    if (state.missing) continue;
    g.wokeAt = Date.now();
    // already on its way up: wait for it instead of starting it twice
    if (state.code === 0 && /"vmState"\s*:\s*"(STARTING|STARTED)"/.test(state.stdout)) return "Rancher Desktop";
    return launch(rdctl, ["start"]) ? "Rancher Desktop" : null;
  }
  if (fs.existsSync(DOCKER_DESKTOP_WINDOWS) && launch(DOCKER_DESKTOP_WINDOWS, [])) {
    g.wokeAt = Date.now();
    return "Docker Desktop";
  }
  return null;
}

export type EngineDeps = { status: () => Promise<EngineStatus>; start: () => Promise<EngineStatus>; wake: () => Promise<string | null>; sleep: (ms: number) => Promise<unknown>; now: () => number };
const realDeps: EngineDeps = { status: engineStatus, start: startEngine, wake: wakeEngine, sleep, now: Date.now };

/**
 * Gets MySQL ready whatever state it is in: wakes Docker when it is off, starts the container when it is stopped or missing,
 * and waits. Returns the last status: "ready", or why it could not be (no docker program at all, the time ran out, or
 * `shouldStop` said stop). `onStep` hears each new thing being waited for, once.
 */
export async function ensureEngineReady(opts: { maxMs: number; onStep?: (label: string) => void; shouldStop?: () => boolean; pollMs?: number }, deps: EngineDeps = realDeps): Promise<EngineStatus> {
  const deadline = deps.now() + opts.maxMs;
  let last = "";
  const say = (label: string) => {
    if (label !== last) opts.onStep?.(label);
    last = label;
  };
  let st = await deps.status();
  while (st.state !== "ready") {
    if (st.state === "no-docker" || opts.shouldStop?.() || deps.now() >= deadline) return st;
    if (st.state === "engine-off") {
      const woke = await deps.wake();
      say(woke ? `Docker is not running, starting ${woke} (about a minute)` : "Waiting for Docker to start");
    } else if (st.state === "absent" || st.state === "stopped") {
      say("Starting MySQL");
      await deps.start();
    } else say(st.detail.replace(/…$/, "") || "Waiting for MySQL to be ready");
    await deps.sleep(opts.pollMs ?? 3000);
    st = await deps.status();
  }
  return st;
}

/** Throws a message if MySQL is not ready; creates the SELECT-only practice user once. */
async function ensureReady(): Promise<string | null> {
  const st = await engineStatus();
  if (st.state !== "ready") return st.detail;
  if (!g.inited) {
    const r = await mysql(
      "root",
      `CREATE USER IF NOT EXISTS '${USER}'@'localhost' IDENTIFIED BY '${USER_PW}';\nGRANT SELECT ON \`ip\\_%\`.* TO '${USER}'@'localhost';\n`
    );
    if (r.code !== 0) return mysqlError(r);
    g.inited = true;
  }
  return null;
}

/* ------------------------------- query handling ------------------------------- */

/** Rows of mysql's --batch output: a header line, then one tab separated line per row (nothing at all for an empty result). */
function parseBatch(stdout: string, maxRows = 200): Grid {
  const lines = stdout.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  if (!lines.length) return { columns: [], rows: [], truncated: false };
  const rows = lines.slice(1).map((l) => l.split("\t"));
  return { columns: lines[0].split("\t"), rows, truncated: rows.length > maxRows };
}

/** One SELECT (or WITH ... SELECT) and nothing else. Returns the cleaned statement, or an error message. */
export function checkSingleSelect(sql: string): { sql: string } | { error: string } {
  let code = "";
  let i = 0;
  let semis = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    const two = sql.slice(i, i + 2);
    if (c === "'" || c === '"' || c === "`") {
      const q = c;
      code += q;
      i++;
      while (i < n && sql[i] !== q) {
        if (sql[i] === "\\" && q !== "`") i++;
        i++;
      }
      code += q;
      i++;
    } else if (two === "/*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? n : end + 2;
      code += " ";
    } else if (two === "--" && /[\s]|$/.test(sql[i + 2] ?? " ")) {
      while (i < n && sql[i] !== "\n") i++;
      code += " ";
    } else if (c === "#") {
      while (i < n && sql[i] !== "\n") i++;
      code += " ";
    } else if (c === ";") {
      semis++;
      code += ";";
      i++;
    } else {
      code += c;
      i++;
    }
  }
  const trimmed = code.replace(/[\s;]+$/g, "");
  if (!trimmed.trim()) return { error: "Write a query first." };
  if (trimmed.includes(";")) return { error: "Run one statement at a time." };
  if (!/^\s*(\(\s*)*(select|with)\b/i.test(trimmed)) return { error: "Only SELECT queries (or WITH ... SELECT) can be run here." };
  void semis;
  return { sql: sql.replace(/[\s;]+$/g, "") };
}

// 1500 and 1500.00 are the same answer: numbers are compared by value, everything else as text
const cell = (v: string) => (/^-?\d+(\.\d+)?$/.test(v) ? String(Number(v)) : v);
const canon = (row: string[]) => row.map(cell).join("\u0001");

export function compareGrids(got: Grid, want: Grid, orderMatters: boolean): Verdict {
  const namesDiffer = got.columns.map((c) => c.toLowerCase()).join(",") !== want.columns.map((c) => c.toLowerCase()).join(",");
  if (got.columns.length && want.columns.length && got.columns.length !== want.columns.length) {
    return { ok: false, message: `Your query returns ${got.columns.length} column${got.columns.length === 1 ? "" : "s"}; the expected output has ${want.columns.length}.`, missing: [], extra: [], namesDiffer };
  }
  const have = new Map<string, number>();
  for (const r of got.rows) have.set(canon(r), (have.get(canon(r)) ?? 0) + 1);
  const need = new Map<string, number>();
  for (const r of want.rows) need.set(canon(r), (need.get(canon(r)) ?? 0) + 1);
  const missing: string[][] = [];
  const extra: string[][] = [];
  let matched = 0;
  for (const r of want.rows) {
    const k = canon(r);
    const left = have.get(k) ?? 0;
    if (left > 0) {
      have.set(k, left - 1);
      matched++;
    } else missing.push(r);
  }
  for (const r of got.rows) {
    const k = canon(r);
    const left = need.get(k) ?? 0;
    if (left > 0) need.set(k, left - 1);
    else extra.push(r);
  }
  const sameSet = !missing.length && !extra.length;
  // (a query that returns more rows than expected has no row to compare with at the end: that is a wrong set, not an order problem)
  const sameOrder = !orderMatters || (got.rows.length === want.rows.length && got.rows.every((r, i) => canon(r) === canon(want.rows[i])));
  const ok = sameSet && sameOrder;
  const message = ok
    ? `All ${want.rows.length} row${want.rows.length === 1 ? "" : "s"} match.`
    : sameSet
      ? "The right rows, but in the wrong order. This task needs the order shown in the expected output."
      : `${matched} of ${want.rows.length} expected row${want.rows.length === 1 ? "" : "s"} match${extra.length ? `, and ${extra.length} row${extra.length === 1 ? "" : "s"} should not be there` : ""}.`;
  return { ok, message, missing: missing.slice(0, 8), extra: extra.slice(0, 8), namesDiffer };
}

export const taskDb = (session: number, q: string) => `ip_s${Math.trunc(session)}_${q.toLowerCase().replace(/[^a-z0-9]/g, "")}`;

// A task's schema runs as root, so it may only build tables and rows (the check script enforces the same)
const FORBIDDEN_SCHEMA = /\b(drop\s+(database|user|schema)|create\s+(database|schema|user)|alter\s+user|grant|revoke|set\s+global|load\s+data|into\s+(outfile|dumpfile)|shutdown|use\s+\w+\s*;|install\s+plugin|source\s)/i;

async function loadSchema(db: string, schema: string): Promise<string | null> {
  if (FORBIDDEN_SCHEMA.test(schema)) return "The schema of this task may only hold CREATE TABLE and INSERT statements.";
  const h = hash(schema);
  if (g.loaded.get(db) === h) return null;
  const r = await mysql("root", `DROP DATABASE IF EXISTS \`${db}\`;\nCREATE DATABASE \`${db}\` CHARACTER SET utf8mb4;\nUSE \`${db}\`;\n${schema}\n`, undefined, 40_000);
  if (r.code !== 0) return `The schema could not be loaded: ${mysqlError(r)}`;
  g.loaded.set(db, h);
  return null;
}

/** The first `max` rows of a grid, with `truncated` telling whether there were more. */
export const capGrid = (g: Grid, max = 200): Grid => ({ ...g, rows: g.rows.slice(0, max), truncated: g.rows.length > max });

export async function expectedFor(db: string, schema: string, solution: string): Promise<{ grid: Grid } | { error: string }> {
  const key = hash(db + "\u0000" + schema + "\u0000" + solution);
  const hit = g.expected.get(key);
  if (hit) return { grid: hit };
  const r = await mysql("root", solution, db);
  if (r.code !== 0) return { error: `The reference query failed: ${mysqlError(r)}` };
  const grid = parseBatch(r.stdout, 500);
  g.expected.set(key, grid);
  return { grid };
}

export async function runTask(o: { db: string; schema: string; solution: string; orderMatters: boolean; sql: string | null }): Promise<RunOutcome> {
  const t0 = Date.now();
  const fail = (error: string, engine: EngineState = "ready"): RunOutcome => ({ result: null, expected: null, verdict: null, error, ms: Date.now() - t0, engine });
  const notReady = await ensureReady();
  if (notReady) return fail(notReady, (await engineStatus()).state);
  const lerr = await loadSchema(o.db, o.schema);
  if (lerr) return fail(lerr);
  const exp = await expectedFor(o.db, o.schema, o.solution);
  if ("error" in exp) return fail(exp.error);
  const expected = capGrid(exp.grid);
  if (o.sql === null) return { result: null, expected, verdict: null, error: null, ms: Date.now() - t0, engine: "ready" };

  const chk = checkSingleSelect(o.sql);
  if ("error" in chk) return { ...fail(chk.error), expected };
  const t1 = Date.now();
  const r = await mysql("practice", `SET SESSION MAX_EXECUTION_TIME=5000;\n${chk.sql};\n`, o.db, 15_000);
  const ms = Date.now() - t1;
  if (r.code !== 0) return { result: null, expected, verdict: null, error: mysqlError(r), ms, engine: "ready" };
  const got = parseBatch(r.stdout, 500);
  const verdict = compareGrids(got, exp.grid, o.orderMatters);
  return { result: capGrid(got), expected, verdict, error: null, ms, engine: "ready" };
}

/** Drops the throwaway databases of a deleted session. Best effort: it never starts Docker just for this. */
export async function dropSessionDatabases(session: number): Promise<void> {
  const n = Math.trunc(session);
  if ((await engineStatus()).state !== "ready") return;
  const r = await mysql("root", `SHOW DATABASES LIKE 'ip\\\\_s${n}\\\\_%';`);
  if (r.code !== 0) return;
  const names = parseBatch(r.stdout, 1000).rows.map((row) => row[0]).filter((d) => new RegExp(`^ip_s${n}_q\\d+$`).test(d));
  if (names.length) await mysql("root", names.map((d) => `DROP DATABASE IF EXISTS \`${d}\`;`).join("\n"));
  for (const d of names) g.loaded.delete(d);
}

/** Each table of a task's schema with its columns and the first rows, for the schema panel. */
export async function previewTables(db: string, schema: string): Promise<{ tables: TablePreview[] } | { error: string }> {
  const notReady = await ensureReady();
  if (notReady) return { error: notReady };
  const lerr = await loadSchema(db, schema);
  if (lerr) return { error: lerr };
  const meta = await mysql(
    "root",
    `SELECT table_name, column_name, column_type FROM information_schema.columns WHERE table_schema='${db}' ORDER BY table_name, ordinal_position;`
  );
  if (meta.code !== 0) return { error: mysqlError(meta) };
  const byTable = new Map<string, { name: string; type: string }[]>();
  for (const row of parseBatch(meta.stdout, 10_000).rows) {
    const [t, c, ty] = row;
    if (!byTable.has(t)) byTable.set(t, []);
    byTable.get(t)!.push({ name: c, type: ty });
  }
  const tables = await Promise.all(
    [...byTable.entries()].map(async ([name, columns]) => {
      const [rows, count] = await Promise.all([mysql("root", `SELECT * FROM \`${name}\` LIMIT 5;`, db), mysql("root", `SELECT COUNT(*) FROM \`${name}\`;`, db)]);
      return { name, columns, rows: parseBatch(rows.stdout, 5).rows, total: Number(parseBatch(count.stdout).rows[0]?.[0] ?? 0) };
    })
  );
  return { tables };
}
