import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Run, RunOptions } from "../../lib/claude/claudeRun";
import { BrainError, createBrain, type BrainDeps, type BrainEvent, type InterviewBrain } from "../../lib/interview/interviewBrain";
import { interviewerOptions, type PromptTurn } from "../../lib/interview/interviewPrompts";
import { makeRound } from "./fixtures";

// A pretend `claude`: every process it "starts" is recorded, and the script decides what each message gets back.

type Call = { options: RunOptions; sent: string[]; run: Run; closed: boolean };
type Script = (call: Call, text: string, n: number) => void;

const delta = (c: Call, text: string) => c.options.onEvent({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
const result = (c: Call, text: string, extra: Record<string, unknown> = {}) =>
  c.options.onEvent({ type: "result", subtype: "success", is_error: false, result: text, total_cost_usd: 0.01, ...extra });
const die = (c: Call, code = 1) => {
  if (c.closed) return;
  c.closed = true;
  c.options.onClose(code);
};
const later = (fn: () => void) => setTimeout(fn, 1);
const reply = (text: string): Script => (c) => later(() => (delta(c, text), result(c, text)));

function harness(script: Script, over: Partial<BrainDeps> = {}) {
  const calls: Call[] = [];
  const deps: Partial<BrainDeps> = {
    find: () => "claude",
    makeDir: () => fs.mkdtempSync(path.join(os.tmpdir(), "brain-test-")),
    run: (o) => {
      const run: Run = { child: null, timer: null };
      const call: Call = { options: o, sent: [], run, closed: false };
      calls.push(call);
      if (o.inputFormat === "stream-json") {
        run.send = (text) => {
          if (call.closed) return false;
          call.sent.push(text);
          script(call, text, call.sent.length);
          return true;
        };
        run.end = () => {};
      } else later(() => script(call, o.prompt ?? "", 1));
      return run;
    },
    kill: (run) => {
      const call = calls.find((c) => c.run === run);
      if (call) later(() => die(call, 0));
    },
    ...over,
  };
  return { calls, deps };
}

const round = makeRound(0, "dsa", { topic: { kind: "problem", ref: "p-lc1", title: "1. Two Sum", hints: [] }, brief: "notes", timeBoxMin: 45 });
const settings = { persona: "neutral" as const };
const make = (h: ReturnType<typeof harness>, extra: Record<string, unknown> = {}): InterviewBrain => createBrain({ round, settings, deps: h.deps, ...extra });

async function collect(gen: AsyncGenerator<BrainEvent>): Promise<BrainEvent[]> {
  const out: BrainEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}
const sentences = (ev: BrainEvent[]) => ev.filter((e) => e.type === "sentence").map((e) => (e as { text: string }).text);
const history: PromptTurn[] = [
  { who: "interviewer", text: "Here is the problem." },
  { who: "me", text: "Can the array be empty?" },
];

test("a reply streams sentence by sentence and ends with done", async () => {
  const h = harness((c) =>
    later(() => {
      delta(c, "Okay, let's start. ");
      delta(c, "How would you ");
      delta(c, "find it? ");
      result(c, "Okay, let's start. How would you find it? ");
    }),
  );
  const ev = await collect(make(h).ask("hello"));
  assert.deepEqual(ev.filter((e) => e.type === "sentence"), [
    { type: "sentence", i: 0, text: "Okay, let's start." },
    { type: "sentence", i: 1, text: "How would you find it?" },
  ]);
  const done = ev[ev.length - 1] as Extract<BrainEvent, { type: "done" }>;
  assert.equal(done.type, "done");
  assert.equal(done.text, "Okay, let's start. How would you find it?");
  assert.equal(done.partial, false);
  assert.ok(done.ms.total >= 0 && done.ms.firstSentence !== null);
});

test("the end-of-round marker comes out as a control event, not as speech", async () => {
  const h = harness(reply("Thanks, that is all for today. [[END_ROUND]]"));
  const ev = await collect(make(h).ask("time is up"));
  assert.deepEqual(sentences(ev), ["Thanks, that is all for today."]);
  assert.ok(ev.some((e) => e.type === "control" && e.flag === "END_ROUND"));
  assert.ok(!(ev[ev.length - 1] as { text: string }).text.includes("["));
});

test("a CLI that sends no partial events still gets its reply spoken from the final result", async () => {
  const h = harness((c) => later(() => result(c, "Fine. Next question?")));
  assert.deepEqual(sentences(await collect(make(h).ask("x"))), ["Fine.", "Next question?"]);
});

test("one process serves the whole round, started with no tools, the interviewer prompt and an empty folder of its own", async () => {
  const h = harness(reply("One. "));
  const brain = make(h);
  await collect(brain.ask("first"));
  await collect(brain.ask("second"));
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.calls[0].sent, ["first", "second"]); // no history preamble: nothing was lost
  const o = h.calls[0].options;
  assert.equal(o.tools, "");
  assert.equal(o.inputFormat, "stream-json");
  assert.equal(o.systemPrompt, interviewerOptions(round, settings).systemPrompt);
  assert.ok(!o.allowedTools);
  const dir = o.cwd!;
  assert.notEqual(path.resolve(dir), path.resolve(process.cwd()));
  assert.deepEqual(fs.readdirSync(dir), []);
  brain.close();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(fs.existsSync(dir), false);
});

test("a process that went away between turns is rebuilt from the saved turns", async () => {
  const h = harness(reply("Sure. "));
  const brain = make(h);
  await collect(brain.ask("first"));
  die(h.calls[0]);
  const ev = await collect(brain.ask("what now", { history }));
  assert.deepEqual(sentences(ev), ["Sure."]);
  assert.equal(h.calls.length, 2);
  const first = h.calls[1].sent[0];
  assert.ok(first.startsWith("<history>"));
  assert.ok(first.includes("Can the array be empty?"));
  assert.ok(first.endsWith("what now"));
});

test("a process that dies before answering is replaced once, and the person never sees the failure", async () => {
  const h = harness((c, _t, n) => (c === h.calls[0] ? later(() => die(c)) : reply("Back again. ")(c, _t, n)));
  const ev = await collect(make(h).ask("hello", { history }));
  assert.deepEqual(sentences(ev), ["Back again."]);
  assert.equal(h.calls.length, 2);
  assert.ok(h.calls[1].sent[0].startsWith("<history>"));
});

test("when the long-lived process keeps failing, each turn falls back to a single run, and stays there", async () => {
  const h = harness((c, text) => {
    if (c.options.inputFormat === "stream-json") later(() => die(c));
    else reply("Single run. ")(c, text, 1);
  });
  const brain = make(h);
  assert.deepEqual(sentences(await collect(brain.ask("hello", { history }))), ["Single run."]);
  const single = h.calls[h.calls.length - 1].options;
  assert.equal(single.inputFormat, undefined);
  assert.ok(single.prompt!.includes("<history>") && single.prompt!.endsWith("hello"));
  assert.equal(single.tools, "");
  assert.equal(single.systemPrompt, interviewerOptions(round, settings).systemPrompt);
  const before = h.calls.length;
  await collect(brain.ask("again", { history }));
  assert.equal(h.calls.length, before + 1); // straight to a single run, no new long-lived process
  assert.equal(h.calls[h.calls.length - 1].options.inputFormat, undefined);
});

test("when nothing works the error says so and can be retried", async () => {
  const h = harness((c) => later(() => die(c)));
  await assert.rejects(collect(make(h).ask("hello")), (e: unknown) => e instanceof BrainError && e.code === "claude_failed" && e.retryable === true);
  const h2 = harness((c) => later(() => result(c, "", { is_error: true, subtype: "error_max_budget_usd" })));
  await assert.rejects(collect(make(h2).ask("hello")), (e: unknown) => e instanceof BrainError && e.code === "claude_failed");
});

test("without the claude program there is nothing to retry", async () => {
  const h = harness(reply("x"), { find: () => null });
  await assert.rejects(collect(make(h).ask("hello")), (e: unknown) => e instanceof BrainError && e.code === "claude_missing" && e.retryable === false);
  assert.equal(h.calls.length, 0);
});

test("a reply that never comes ends as a timeout and the stuck process is stopped", async () => {
  const h = harness(() => {});
  await assert.rejects(collect(make(h, { turnTimeoutMs: 40 }).ask("hello")), (e: unknown) => e instanceof BrainError && e.code === "timeout" && e.retryable === true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(h.calls[0].closed, true);
  assert.equal(h.calls.length, 1); // a timeout is not retried: the person has waited long enough
});

test("a process that dies mid-reply gives what was already said, and the next turn gets a fresh one", async () => {
  let n = 0;
  const h = harness((c, t, k) => {
    if (n++ === 0) later(() => (delta(c, "First sentence. Second part that is cu"), die(c)));
    else reply("Recovered. ")(c, t, k);
  });
  const brain = make(h);
  const ev = await collect(brain.ask("hello"));
  assert.deepEqual(sentences(ev), ["First sentence."]);
  const done = ev[ev.length - 1] as Extract<BrainEvent, { type: "done" }>;
  assert.equal(done.partial, true);
  assert.equal(done.text, "First sentence.");
  assert.deepEqual(sentences(await collect(brain.ask("go on", { history }))), ["Recovered."]);
  assert.equal(h.calls.length, 2);
});

test("an abandoned reply is waited for before the next message is sent", async () => {
  const h = harness((c, _t, n) => {
    if (n === 1) later(() => delta(c, "A first sentence. And more to come"));
    else reply("Second answer. ")(c, _t, n);
  });
  const brain = make(h);
  const ctl = new AbortController();
  const stream = brain.ask("one", { signal: ctl.signal });
  const first: BrainEvent[] = [];
  for await (const e of stream) {
    first.push(e);
    ctl.abort(); // the candidate started talking over the interviewer
  }
  assert.deepEqual(sentences(first), ["A first sentence."]);
  const second = collect(brain.ask("two"));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(h.calls[0].sent.length, 1); // still busy finishing the old reply
  result(h.calls[0], "A first sentence. And more to come.");
  assert.deepEqual(sentences(await second), ["Second answer."]);
  assert.deepEqual(h.calls[0].sent, ["one", "two"]);
});

test("an abandoned reply that never finishes does not block the next one forever", async () => {
  const h = harness((c, t, n) => (c === h.calls[0] && n === 1 ? later(() => delta(c, "Hang on. ")) : reply("Fresh start. ")(c, t, n)));
  const brain = make(h, { settleMs: 40 });
  const ctl = new AbortController();
  for await (const _ of brain.ask("one", { signal: ctl.signal })) ctl.abort();
  const ev = await collect(brain.ask("two", { history }));
  assert.deepEqual(sentences(ev), ["Fresh start."]);
  assert.equal(h.calls.length, 2);
  assert.ok(h.calls[1].sent[0].startsWith("<history>"));
});
