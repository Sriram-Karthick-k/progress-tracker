// Server-only: runs the user's own `claude` CLI headlessly in this project, the same thing as typing the
// prompt into Claude Code. Shared by the practice-session job (lib/claude/claudeJob.ts) and the weekly-plan job
// (lib/plan/planJob.ts). Both keep the same safety rules:
//  - the prompt is fixed text built by us; the browser only ever picks values from a short list;
//  - the CLI may only read files, write inside one folder, and run our own helper script. Everything else
//    is denied (permission mode dontAsk);
//  - user-level settings, plugins, hooks and MCP servers are not loaded; a spending cap and a time cap apply.

import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MODEL = "sonnet";
const MAX_BUDGET_USD = "3";

/** The `claude` executable: on PATH, or in the installer's default folder. */
export function findClaude(): string | null {
  const exe = process.platform === "win32" ? ["claude.exe"] : ["claude"];
  const dirs = [...(process.env.PATH ?? "").split(path.delimiter), path.join(os.homedir(), ".local", "bin")].filter(Boolean);
  for (const d of dirs) for (const e of exe) {
    const p = path.join(d, e);
    try {
      if (fs.statSync(p).isFile()) return p;
    } catch {
      /* not here */
    }
  }
  return null;
}

export function killTree(child: ChildProcess) {
  if (!child.pid) return;
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  else child.kill("SIGTERM");
}

export function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c?.text === "string" ? c.text : "")).join("\n");
  return "";
}

export type RunOptions = {
  claude: string;
  /** The one prompt of a single run. Leave it out when `inputFormat` is "stream-json": the messages come through `run.send`. */
  prompt?: string;
  /** e.g. "Read,Glob,Grep,Write(/content/plans/**),Bash(node scripts/plan-tools.mjs:*)" */
  allowedTools?: string;
  disallowedTools?: string;
  /** Built-in tools to make available at all: "" means none (the interview brain uses this). */
  tools?: string;
  /** Replaces the default system prompt. */
  systemPrompt?: string;
  /** Reasoning effort: low, medium, high, xhigh or max. */
  effort?: string;
  /** Working folder of the process. Default: this project. The interview brain passes an empty temporary folder. */
  cwd?: string;
  /**
   * "stream-json": one long-lived process that reads further user messages from its stdin (`run.send`) and answers
   * each with a `result` event. Default: a single run with `prompt`.
   */
  inputFormat?: "stream-json";
  /** Also emit `stream_event` partial messages, so text can be spoken sentence by sentence while it streams. */
  includePartialMessages?: boolean;
  /** Stderr text as it arrives (for working out why a run failed). Never shown in the page. */
  onStderr?: (chunk: string) => void;
  maxMinutes: number;
  onEvent: (ev: Record<string, any>) => void;
  onClose: (code: number | null) => void;
  /** The program could not start. `onClose` is not called after this. */
  onError: (message: string) => void;
  onTimeout: () => void;
  /** Every raw output line is appended here (for working out why a run failed). Local only, never shown in the page. */
  logFile?: string;
};

export type Run = {
  child: ChildProcess | null;
  timer: NodeJS.Timeout | null;
  /** Streaming mode only: send one user message. False when the process is not running or its input is closed. */
  send?: (text: string) => boolean;
  /** Streaming mode only: close the input so the process finishes after its current answer. */
  end?: () => void;
};

export function runClaude(o: RunOptions): Run {
  const run: Run = { child: null, timer: null };
  const streaming = o.inputFormat === "stream-json";
  const args = streaming ? ["-p", "--input-format", "stream-json"] : ["-p", o.prompt ?? ""];
  args.push(
    "--output-format", "stream-json",
    "--verbose",
    "--no-session-persistence",
    "--setting-sources", "project,local",
    "--strict-mcp-config",
    "--model", MODEL,
    "--max-budget-usd", MAX_BUDGET_USD,
    "--permission-mode", "dontAsk",
  );
  if (o.allowedTools) args.push("--allowedTools", o.allowedTools);
  if (o.tools !== undefined) args.push("--tools", o.tools);
  if (o.systemPrompt) args.push("--system-prompt", o.systemPrompt);
  if (o.effort) args.push("--effort", o.effort);
  if (o.includePartialMessages) args.push("--include-partial-messages");
  if (o.disallowedTools) args.push("--disallowedTools", o.disallowedTools);

  try {
    const child = spawn(o.claude, args, {
      cwd: o.cwd ?? process.cwd(),
      stdio: [streaming ? "pipe" : "ignore", "pipe", "pipe"] as ["pipe" | "ignore", "pipe", "pipe"],
      windowsHide: true,
      env: process.env,
    });
    run.child = child;
    if (streaming && child.stdin) {
      const stdin = child.stdin;
      stdin.on("error", () => {
        /* the process went away; onClose tells the caller */
      });
      run.send = (text) => {
        if (!stdin.writable || child.killed || child.exitCode !== null) return false;
        stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text }] } }) + "\n");
        return true;
      };
      run.end = () => {
        if (stdin.writable) stdin.end();
      };
    }
    let buf = "";
    if (o.logFile) {
      try {
        fs.mkdirSync(path.dirname(o.logFile), { recursive: true });
        fs.writeFileSync(o.logFile, "");
      } catch {
        /* logging is optional */
      }
    }
    child.stdout!.on("data", (d: Buffer) => {
      if (o.logFile) {
        try {
          fs.appendFileSync(o.logFile, d);
        } catch {
          /* optional */
        }
      }
      buf += d.toString("utf8");
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        try {
          o.onEvent(JSON.parse(line));
        } catch {
          /* not an event line */
        }
      }
    });
    child.stderr!.on("data", (d: Buffer) => {
      o.onStderr?.(d.toString("utf8")); // progress noise otherwise; never shown in the page
    });
    child.on("error", (e) => o.onError(`Could not start Claude: ${e.message}`));
    child.on("close", (code) => o.onClose(code));
    run.timer = setTimeout(() => {
      o.onTimeout();
      killTree(child);
    }, o.maxMinutes * 60_000);
  } catch (e) {
    o.onError(`Could not start Claude: ${(e as Error).message}`);
  }
  return run;
}
