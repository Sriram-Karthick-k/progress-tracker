// Server-only: runs the user's own `claude` CLI headlessly in this project, the same thing as typing the
// prompt into Claude Code. Shared by the practice-session job (lib/claudeJob.ts) and the weekly-plan job
// (lib/planJob.ts). Both keep the same safety rules:
//  - the prompt is fixed text built by us; the browser only ever picks values from a short list;
//  - the CLI may only read files, write inside one folder, and run our own helper script. Everything else
//    is denied (permission mode dontAsk);
//  - user-level settings, plugins, hooks and MCP servers are not loaded; a spending cap and a time cap apply.

import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MODEL = "sonnet";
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
  prompt: string;
  /** e.g. "Read,Glob,Grep,Write(/content/plans/**),Bash(node scripts/plan-tools.mjs:*)" */
  allowedTools: string;
  disallowedTools?: string;
  maxMinutes: number;
  onEvent: (ev: Record<string, any>) => void;
  onClose: (code: number | null) => void;
  /** The program could not start. `onClose` is not called after this. */
  onError: (message: string) => void;
  onTimeout: () => void;
  /** Every raw output line is appended here (for working out why a run failed). Local only, never shown in the page. */
  logFile?: string;
};

export type Run = { child: ChildProcess | null; timer: NodeJS.Timeout | null };

export function runClaude(o: RunOptions): Run {
  const run: Run = { child: null, timer: null };
  const args = [
    "-p",
    o.prompt,
    "--output-format", "stream-json",
    "--verbose",
    "--no-session-persistence",
    "--setting-sources", "project,local",
    "--strict-mcp-config",
    "--model", MODEL,
    "--max-budget-usd", MAX_BUDGET_USD,
    "--permission-mode", "dontAsk",
    "--allowedTools", o.allowedTools,
  ];
  if (o.disallowedTools) args.push("--disallowedTools", o.disallowedTools);

  try {
    const child = spawn(o.claude, args, { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: process.env });
    run.child = child;
    let buf = "";
    if (o.logFile) {
      try {
        fs.mkdirSync(path.dirname(o.logFile), { recursive: true });
        fs.writeFileSync(o.logFile, "");
      } catch {
        /* logging is optional */
      }
    }
    child.stdout.on("data", (d: Buffer) => {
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
    child.stderr.on("data", () => {
      /* progress noise; never shown */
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
