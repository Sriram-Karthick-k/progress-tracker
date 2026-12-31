#!/usr/bin/env node
// Helper for whoever plans a study week (Claude, following content/plans/rules.md).
//
//   node scripts/plan-tools.mjs check <monday> [--context <path>]
//       validates content/plans/<monday>.json against what the app knew when it asked for the plan
//       (content/plans/.work/context.json): real ids, the daily time budget, days off, the past left alone.
//       Prints READY when nothing failed.
//
// Plain Node, no dependencies. The rules themselves live in lib/plan/planParse.ts (validatePlan).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Node warns that lib/*.ts has no "type" in package.json; harmless, and noise for whoever reads the output
process.removeAllListeners("warning");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLAN_DIR = path.join(ROOT, "content", "plans");
const { validatePlan, isDateString, mondayOf } = await import(pathToFileURL(path.join(ROOT, "lib", "plan", "planParse.ts")).href);

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

function check(week) {
  if (!isDateString(week) || mondayOf(week) !== week) return fail("usage: check <the Monday of the week, YYYY-MM-DD>");
  const file = path.join(PLAN_DIR, `${week}.json`);
  if (!fs.existsSync(file)) return fail(`content/plans/${week}.json does not exist. Write the plan there first.`);

  const ctxFile = path.resolve(ROOT, flag("context", path.join("content", "plans", ".work", "context.json")));
  if (!fs.existsSync(ctxFile)) return fail("There is no context file. The Plan page writes it when it asks for a plan: start the plan from the page.");
  const ctx = JSON.parse(fs.readFileSync(ctxFile, "utf8"));
  if (ctx.week !== week) return fail(`The context is for the week of ${ctx.week}, not ${week}.`);

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return fail(`FAIL  content/plans/${week}.json is not valid JSON: ${e.message}`);
  }

  const issues = validatePlan(raw, ctx);
  const count = { pass: 0, warn: 0, fail: 0 };
  for (const i of issues) {
    count[i.level]++;
    if (i.level !== "pass") console.log(`${i.level.toUpperCase().padEnd(4)}  ${i.msg}`);
  }
  console.log(`\n${count.fail ? "NOT READY" : "READY"}: ${count.pass} passed, ${count.warn} warnings, ${count.fail} failed.`);
  if (count.fail) process.exit(1);
}

if (args[0] === "check") check(args[1]);
else fail("usage: node scripts/plan-tools.mjs check <monday> [--context <path>]");
