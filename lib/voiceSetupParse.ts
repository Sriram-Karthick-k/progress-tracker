// What voice-service/setup.ps1 prints, read into the progress the page shows. Pure and client-safe, so the same file
// serves the server (which runs the script) and the tests.
//
// The script prints one of these per line, everything else is plain log:
//   STEP <environment|packages|models|benchmark|done> <0 to 100> <what is happening>
//   ERROR <what went wrong, in words I can act on>

export const SETUP_STEPS = ["environment", "packages", "models", "benchmark", "done"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export const STEP_LABEL: Record<SetupStep, string> = {
  environment: "Preparing the Python environment",
  packages: "Installing the speech packages",
  models: "Downloading the speech and voice models",
  benchmark: "Testing the speed on this PC",
  done: "Ready",
};

export type SetupProgress = {
  step: SetupStep | null;
  /** 0 to 100 over the whole setup; it never goes back. */
  pct: number;
  message: string;
  /** The last lines of the script's output, for the details. */
  log: string[];
  error: string | null;
};

export const EMPTY_SETUP: SetupProgress = { step: null, pct: 0, message: "", log: [], error: null };

const LOG_LINES = 40;
const LOG_CHARS = 200;
const MESSAGE_CHARS = 300;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

const clean = (s: string, max: number) => s.replace(ANSI, "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

/** Folds one line of the script's output into the progress. */
export function applySetupLine(prev: SetupProgress, rawLine: string): SetupProgress {
  const line = rawLine.replace(ANSI, "").replace(/\r$/, "").trim();
  if (!line) return prev;

  const error = /^ERROR\s+(.+)$/.exec(line);
  if (error) return { ...prev, error: clean(error[1], MESSAGE_CHARS) };

  const step = /^STEP\s+(\S+)\s+(\d+)(?:\s+(.*))?$/.exec(line);
  if (step && (SETUP_STEPS as readonly string[]).includes(step[1])) {
    const pct = Math.min(100, Number(step[2]));
    return { ...prev, step: step[1] as SetupStep, pct: Math.max(prev.pct, pct), message: clean(step[3] ?? "", MESSAGE_CHARS) };
  }

  return { ...prev, log: [...prev.log, clean(line, LOG_CHARS)].slice(-LOG_LINES) };
}

/** A whole output at once (the tests, and a log read back from a file). */
export function foldSetup(output: string): SetupProgress {
  return output.split(/\r?\n/).reduce(applySetupLine, EMPTY_SETUP);
}
