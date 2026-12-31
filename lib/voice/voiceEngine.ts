// Server-only: starts, watches and stops the Python voice service (voice-service/main.py) that hears the microphone
// and speaks the interviewer's replies. Same idea as lib/practice/mysqlEngine.ts: state lives on `globalThis` so a hot reload
// of this file does not lose the running process, and the page only ever polls a status route.
//
// The service listens on 127.0.0.1 only and needs a random per-run token. The token is handed to the page by
// /api/interview/voice (local requests only); the page then talks to the service directly (WebSocket and audio).
// The service exits by itself when this server is gone (it is started with --parent-pid).
//
// The one-time setup (voice-service/setup.ps1: environment, packages, models, a speed test) is a background job here too:
// its printed lines become the progress the page shows (lib/voice/voiceSetupParse.ts), and when it succeeds the engine starts.
//
// States (data-model.md VoiceEngine state): not-set-up, setting-up, starting, ready, error.

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import type { EngineState, VoiceEngineInfo } from "../interview/interviewTypes";
import { EMPTY_SETUP, applySetupLine, type SetupProgress } from "./voiceSetupParse";

const ROOT = process.cwd();
const SERVICE_DIR = path.join(ROOT, "voice-service");
const PYTHON = path.join(SERVICE_DIR, ".venv", process.platform === "win32" ? path.join("Scripts", "python.exe") : path.join("bin", "python"));
const ENGINE_FILE = path.join(SERVICE_DIR, "engine.json");
const DATA_ROOT = path.join(ROOT, "data");
// One pid file per app server (voice-<server pid>.pid): two servers on one PC (npm run dev and the packaged app, say) each
// have their own engine, and neither may stop the other's.
const PID_FILE = path.join(DATA_ROOT, `voice-${process.pid}.pid`);
const DATA_DIR = path.join(ROOT, "data", "interviews");
const DEFAULT_PORT = 7375;
const HEALTH_TIMEOUT_MS = 1500;
const STDERR_LINES = 20;

export type VoiceStatus = VoiceEngineInfo & {
  /** Where the page connects (loopback). Null while the service is not running. */
  url: string | null;
  /** The per-run token. Only given to local requests; the route removes it for anyone else. */
  token: string | null;
};

type G = {
  child: ChildProcess | null;
  /** A start in progress, so two pages asking at once start one engine, not two. */
  launching: Promise<VoiceStatus> | null;
  token: string | null;
  port: number;
  appPort: number;
  startedAt: number;
  error: string | null; // why the last start failed or the process died
  stderr: string[];
  stopping: boolean;
  cleaned: boolean;
  /** The engine died on its own after running for a while (not a failed start): the status route may start it again. */
  crashed: boolean;
  /** When the engine was started lately, so a crash loop gives up after three tries in five minutes. */
  starts: number[];
  /** The setup job: its process, and what it has printed so far (kept after a failure, so the page can say why). */
  setupChild: ChildProcess | null;
  setup: SetupProgress | null;
};
const g = ((globalThis as unknown as { __voiceEngine?: G }).__voiceEngine ??= {
  child: null, launching: null, token: null, port: DEFAULT_PORT, appPort: 7373, startedAt: 0, error: null, stderr: [], stopping: false, cleaned: false, crashed: false, starts: [], setupChild: null, setup: null,
});
g.setupChild ??= null; // a hot reload keeps the object of the older version of this file
g.setup ??= null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type EngineFile = { stt?: string; tts?: string; benchmark?: { sttRtf?: number; ttsRtf?: number } };

function readEngineFile(): EngineFile {
  try {
    return JSON.parse(fs.readFileSync(ENGINE_FILE, "utf8"));
  } catch {
    return {};
  }
}

/** The developer copy counts as set up when the virtual environment, the engine file and the speech model are all there. */
export function isSetUp(): boolean {
  if (!fs.existsSync(PYTHON) || !fs.existsSync(ENGINE_FILE)) return false;
  const stt = readEngineFile().stt ?? "small.en";
  return fs.existsSync(path.join(SERVICE_DIR, "models", `models--Systran--faster-whisper-${stt}`));
}

function setupRunning(): boolean {
  return !!g.setupChild && g.setupChild.exitCode === null;
}

function running(): boolean {
  return !!g.child && g.child.exitCode === null && !g.child.killed;
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

async function freePort(from: number): Promise<number> {
  for (let p = from; p < from + 20; p++) if (await isPortFree(p)) return p;
  throw new Error("No free port for the voice service.");
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // it exists but is not ours to signal
  }
}

/**
 * A service left over from an app server that is gone is stopped, because its token went with that server. A pid file
 * whose server is still running belongs to that server and is left alone. (The service also ends by itself when its
 * parent dies; this only catches the rare one that did not.)
 */
function cleanStale() {
  if (g.cleaned) return;
  g.cleaned = true;
  let files: string[] = [];
  try {
    files = fs.readdirSync(DATA_ROOT);
  } catch {
    return;
  }
  for (const f of files) {
    const m = /^voice(?:-(\d+))?\.pid$/.exec(f);
    if (!m) continue;
    const file = path.join(DATA_ROOT, f);
    const owner = m[1] ? Number(m[1]) : null;
    if (owner === null) {
      fs.rmSync(file, { force: true }); // the old single pid file: who owns it is unknown, so nothing is killed
      continue;
    }
    if (owner === process.pid || alive(owner)) continue;
    try {
      const pid = Number(fs.readFileSync(file, "utf8"));
      if (Number.isInteger(pid) && pid > 0 && isPythonProcess(pid)) killPid(pid);
    } catch {
      /* unreadable: nothing to stop */
    }
    fs.rmSync(file, { force: true });
  }
}

function isPythonProcess(pid: number): boolean {
  if (process.platform !== "win32") return true;
  const r = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
  return /python/i.test(r.stdout ?? "");
}

function killPid(pid: number) {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
  else {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
}

async function health(): Promise<{ status: string; detail: string; stt?: { model: string; computeType: string; device: string }; tts?: { engine: string; voice: string }; benchmark?: { sttRtf?: number; ttsRtf?: number } | null } | null> {
  if (!running() || !g.token) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${g.port}/v1/health`, {
      headers: { "X-Voice-Token": g.token },
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      cache: "no-store",
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function setupInfo(): VoiceEngineInfo["setup"] {
  const p = g.setup;
  return p ? { step: p.step, pct: p.pct, message: p.message, log: p.log.slice(-12), error: p.error } : null;
}

function info(state: EngineState, detail: string, h?: Awaited<ReturnType<typeof health>>): VoiceStatus {
  const file = readEngineFile();
  const live = state === "ready" || state === "starting";
  return {
    state,
    detail,
    stt: h?.stt ?? (file.stt ? { model: file.stt, computeType: "int8", device: "cpu" } : null),
    tts: h?.tts ?? (file.tts ? { engine: file.tts, voice: "" } : null),
    benchmark: file.benchmark ? { sttRtf: file.benchmark.sttRtf ?? null, ttsRtf: file.benchmark.ttsRtf ?? null } : (h?.benchmark ? { sttRtf: h.benchmark.sttRtf ?? null, ttsRtf: h.benchmark.ttsRtf ?? null } : null),
    url: live ? `http://127.0.0.1:${g.port}` : null,
    token: live ? g.token : null,
    setup: state === "setting-up" || (state === "error" && g.setup?.error) ? setupInfo() : null,
  };
}

/** True when the engine is set up, not running, and has not just failed: the status route starts it then. */
export function needsStart(): boolean {
  if (setupRunning() || !isSetUp() || running()) return false;
  if (!g.error) return true;
  return g.crashed && (g.starts ?? []).length < 3; // it died after running for a while: start it again, a few times at most
}

/** Current state of the engine. Cheap: one local health call when the process is running. */
export async function voiceStatus(): Promise<VoiceStatus> {
  cleanStale();
  if (setupRunning()) return info("setting-up", g.setup?.message || "Setting up the voice engine…");
  if (g.setup?.error && !isSetUp()) return info("error", g.setup.error);
  if (!isSetUp()) return info("not-set-up", "The voice engine is not set up on this PC yet.");
  if (!running()) return info("error", g.error ?? "The voice engine is not running.");
  const h = await health();
  if (!h) return info("starting", g.startedAt && Date.now() - g.startedAt > 120_000 ? "Still starting; this is taking longer than usual." : "Starting the voice engine…");
  if (h.status === "ready") return info("ready", "The voice engine is ready.", h);
  if (h.status === "error") return info("error", h.detail || "The voice engine could not load its models.", h);
  return info("starting", "Loading the speech and voice models…", h);
}

/**
 * Starts the service in the background and returns at once; poll voiceStatus() for "ready".
 * `appPort` is the port the page was opened on: the service only accepts requests from that origin.
 */
export function startVoice(appPort: number): Promise<VoiceStatus> {
  g.launching ??= launch(appPort).finally(() => {
    g.launching = null;
  });
  return g.launching;
}

async function launch(appPort: number): Promise<VoiceStatus> {
  cleanStale();
  if (setupRunning()) return voiceStatus(); // the engine starts by itself when the setup is done
  if (!isSetUp()) return voiceStatus();
  g.setup = null; // a setup that failed earlier no longer matters once the engine is there to start
  if (running()) {
    if (g.appPort === appPort) return voiceStatus();
    await stopVoice(); // opened on another port than the one the service was started for: restart it for this one
  }
  g.error = null;
  g.crashed = false;
  g.starts = [...(g.starts ?? []).filter((t) => Date.now() - t < 300_000), Date.now()];
  g.stderr = [];
  g.stopping = false;
  g.token = randomBytes(24).toString("base64url");
  g.appPort = appPort;
  g.port = await freePort(DEFAULT_PORT);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const child = spawn(
      PYTHON,
      [path.join(SERVICE_DIR, "main.py"), "--port", String(g.port), "--app-port", String(appPort), "--parent-pid", String(process.pid), "--data-dir", DATA_DIR],
      { cwd: SERVICE_DIR, windowsHide: true, stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, VOICE_TOKEN: g.token, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" } },
    );
    g.child = child;
    g.startedAt = Date.now();
    fs.mkdirSync(path.dirname(PID_FILE), { recursive: true });
    if (child.pid) fs.writeFileSync(PID_FILE, String(child.pid));
    child.stderr?.on("data", (d: Buffer) => {
      g.stderr.push(...d.toString("utf8").split(/\r?\n/).filter(Boolean));
      if (g.stderr.length > STDERR_LINES) g.stderr.splice(0, g.stderr.length - STDERR_LINES);
    });
    child.on("error", (e) => {
      g.error = `Could not start the voice engine: ${e.message}`;
      g.child = null;
    });
    child.on("exit", (code) => {
      if (g.child === child) g.child = null;
      fs.rmSync(PID_FILE, { force: true });
      if (!g.stopping) {
        g.error = `The voice engine stopped (exit code ${code ?? "?"}). ${g.stderr.slice(-3).join(" ")}`.trim();
        g.crashed = Date.now() - g.startedAt > 15_000;
      }
    });
  } catch (e) {
    g.error = `Could not start the voice engine: ${(e as Error).message}`;
  }
  return voiceStatus();
}

/**
 * Runs voice-service/setup.ps1 in the background and returns at once; poll voiceStatus() for the progress. It can be run
 * again whenever (it skips what is done), which is also how a broken engine is repaired. A running engine is stopped
 * first, because the script may replace the packages it has open. When it succeeds the engine is started.
 */
export async function startSetup(appPort: number): Promise<VoiceStatus> {
  if (setupRunning()) return voiceStatus();
  if (process.platform !== "win32") {
    g.setup = { ...EMPTY_SETUP, error: "The one-click setup is for Windows. On another system, create voice-service/.venv by hand (see voice-service/README.md)." };
    return voiceStatus();
  }
  const script = path.join(SERVICE_DIR, "setup.ps1");
  if (!fs.existsSync(script)) {
    g.setup = { ...EMPTY_SETUP, error: "voice-service/setup.ps1 is missing from this copy of the app." };
    return voiceStatus();
  }
  await stopVoice();
  g.error = null;
  g.crashed = false;
  g.starts = [];
  g.setup = { ...EMPTY_SETUP, step: "environment", message: "Starting the setup" };

  let rest = "";
  const feed = (chunk: Buffer) => {
    const lines = (rest + chunk.toString("utf8")).split(/\r?\n/);
    rest = lines.pop() ?? "";
    for (const line of lines) g.setup = applySetupLine(g.setup ?? EMPTY_SETUP, line);
  };
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script], {
    cwd: SERVICE_DIR,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8", PIP_NO_INPUT: "1" },
  });
  g.setupChild = child;
  child.stdout?.on("data", feed);
  child.stderr?.on("data", feed);
  child.on("error", (e) => {
    g.setup = { ...(g.setup ?? EMPTY_SETUP), error: `The setup could not be started: ${e.message}` };
    g.setupChild = null;
  });
  child.on("exit", (code) => {
    if (rest) g.setup = applySetupLine(g.setup ?? EMPTY_SETUP, rest);
    if (g.setupChild === child) g.setupChild = null;
    const p = g.setup ?? EMPTY_SETUP;
    if (code === 0 && !p.error) {
      g.setup = null;
      if (isSetUp()) void startVoice(appPort);
      else g.setup = { ...p, error: "The setup finished but the voice engine files are not all there. Press Set up again." };
    } else if (!p.error) {
      g.setup = { ...p, error: `The setup stopped (exit code ${code ?? "?"}). Press Set up again; it carries on from where it stopped.` };
    }
  });
  return voiceStatus();
}

/** Asks the service to exit, then makes sure it did. */
export async function stopVoice(): Promise<VoiceStatus> {
  const child = g.child;
  g.stopping = true;
  if (child && g.token) {
    try {
      await fetch(`http://127.0.0.1:${g.port}/v1/shutdown`, { method: "POST", headers: { "X-Voice-Token": g.token }, signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    } catch {
      /* it may already be gone */
    }
    for (let i = 0; i < 10 && child.exitCode === null; i++) await sleep(300);
    if (child.exitCode === null && child.pid) killPid(child.pid);
  }
  g.child = null;
  g.token = null;
  g.error = null;
  fs.rmSync(PID_FILE, { force: true });
  return voiceStatus();
}

export async function restartVoice(appPort: number): Promise<VoiceStatus> {
  await stopVoice();
  return startVoice(appPort);
}

/** Call the running service from the server (for example to delete a loop's recordings). Null when it is not running. */
export async function callVoice(pathAndQuery: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; json: unknown } | null> {
  if (!running() || !g.token) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${g.port}${pathAndQuery}`, {
      method: init.method ?? "GET",
      headers: { "X-Voice-Token": g.token, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}
