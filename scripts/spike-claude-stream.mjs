// Spike S3: can one long-lived `claude -p` process act as the spoken interviewer?
// Runs 5 turns through stream-json in and out with no tools, and prints, per turn:
//   time to the first text token, time to the first complete sentence, total time, the reply,
// and whether turn 5 remembers a fact given in turn 1 (no session file, no tools, empty working folder).
//
//   node scripts/spike-claude-stream.mjs            (uses model "sonnet", effort low)
//   node scripts/spike-claude-stream.mjs --effort medium
//
// Not part of the app. It costs a few cents of the user's own Claude usage.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const effort = process.argv.includes("--effort") ? process.argv[process.argv.indexOf("--effort") + 1] : "low";
const model = process.argv.includes("--model") ? process.argv[process.argv.indexOf("--model") + 1] : "sonnet";

function findClaude() {
  const names = process.platform === "win32" ? ["claude.exe"] : ["claude"];
  const dirs = [...(process.env.PATH ?? "").split(path.delimiter), path.join(os.homedir(), ".local", "bin")].filter(Boolean);
  for (const d of dirs) for (const n of names) {
    const p = path.join(d, n);
    try { if (fs.statSync(p).isFile()) return p; } catch { /* next */ }
  }
  return null;
}

const claude = findClaude();
if (!claude) { console.error("claude CLI not found"); process.exit(1); }

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "interview-spike-"));
const system = [
  "You are a calm senior engineer running a spoken DSA interview.",
  "Speak in 1 to 3 short sentences, plain spoken English, no markdown, no lists, no code.",
  "Ask one question at a time. Never give the full solution.",
].join(" ");

const args = [
  "-p",
  "--input-format", "stream-json",
  "--output-format", "stream-json",
  "--verbose",
  "--include-partial-messages",
  "--no-session-persistence",
  "--setting-sources", "project,local",
  "--strict-mcp-config",
  "--tools", "",
  "--system-prompt", system,
  "--model", model,
  "--effort", effort,
  "--max-budget-usd", "1",
  "--permission-mode", "dontAsk",
];

const child = spawn(claude, args, { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
let stderr = "";
child.stderr.on("data", (d) => { stderr += d.toString(); });

const turns = [
  "Hi. For the record my favourite structure is a deque and my dog is called Biscuit. Please give me the first problem: two sum.",
  "I think I would use a hash map from value to index and do one pass.",
  "The time is O of n and the space is O of n as well.",
  "What if the array is already sorted?",
  "Quick check before we continue: which data structure did I say was my favourite at the very beginning, and what is my dog called?",
];

let buf = "";
let current = null;
let resolveTurn = null;

function newTurn(text) {
  return { text, sentAt: performance.now(), firstToken: null, firstSentence: null, reply: "", done: false, init: null };
}

child.stdout.on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    if (!current) continue;
    const now = performance.now();
    if (ev.type === "stream_event" && ev.event?.type === "content_block_delta" && ev.event.delta?.type === "text_delta") {
      if (current.firstToken === null) current.firstToken = now - current.sentAt;
      current.reply += ev.event.delta.text;
      if (current.firstSentence === null && /[.!?](\s|$)/.test(current.reply)) current.firstSentence = now - current.sentAt;
    } else if (ev.type === "result") {
      current.total = now - current.sentAt;
      current.cost = ev.total_cost_usd;
      current.usage = ev.usage;
      current.isError = ev.is_error;
      current.resultText = ev.result;
      current.done = true;
      resolveTurn?.();
    }
  }
});

child.on("close", (code) => {
  if (current && !current.done) { console.error(`claude exited early (${code}). stderr: ${stderr.slice(0, 500)}`); process.exit(2); }
});

function send(text) {
  current = newTurn(text);
  const msg = { type: "user", message: { role: "user", content: [{ type: "text", text }] } };
  child.stdin.write(JSON.stringify(msg) + "\n");
  return new Promise((r) => { resolveTurn = r; });
}

const rows = [];
const timeout = setTimeout(() => { console.error("timed out after 4 minutes"); child.kill(); process.exit(3); }, 240_000);

for (let n = 0; n < turns.length; n++) {
  await send(turns[n]);
  const c = current;
  rows.push(c);
  const f = (v) => (v == null ? "  n/a" : `${(v / 1000).toFixed(2)}s`);
  console.log(`turn ${n + 1}: first token ${f(c.firstToken)}  first sentence ${f(c.firstSentence)}  total ${f(c.total)}  cost $${(c.cost ?? 0).toFixed(4)}`);
  console.log(`        ${(c.reply || c.resultText || "").replace(/\s+/g, " ").trim()}`);
}
clearTimeout(timeout);
child.stdin.end();
setTimeout(() => child.kill(), 2000);

const last = rows[rows.length - 1];
const answer = (last.reply || last.resultText || "").toLowerCase();
const remembers = answer.includes("deque") && answer.includes("biscuit");
const firstSentences = rows.map((r) => r.firstSentence).filter((v) => v != null).sort((a, b) => a - b);
const median = firstSentences.length ? firstSentences[Math.floor(firstSentences.length / 2)] : null;
console.log("");
console.log(`turn 5 remembers turn 1 (deque + Biscuit): ${remembers}`);
console.log(`median time to first sentence over ${firstSentences.length} turns: ${median == null ? "n/a" : (median / 1000).toFixed(2) + "s"}`);
console.log(`model ${model}, effort ${effort}, persistent process, no tools, cwd ${cwd}`);
try { fs.rmSync(cwd, { recursive: true, force: true }); } catch { /* temp */ }
