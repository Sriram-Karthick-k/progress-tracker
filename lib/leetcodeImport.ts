// Reading the solved list you paste into the Import panel. Pure: no files, so the browser and the server can both use it.
//
// LeetCode only shows a full solved list to a signed-in browser, and the app never holds your login. So the panel gives you a short
// snippet to run in the console of your own leetcode.com tab (it uses that tab's own session), and you paste what it copied.
// The paste is read forgivingly: the snippet's output, the raw GraphQL answer, or just a list of numbers all work.

/**
 * Run in the DevTools console of a signed-in leetcode.com tab: asks LeetCode for your progress and copies the list.
 * The console's copy() only exists while a command runs synchronously, so after the requests (await) it can be missing: then the list
 * is kept in window.leetcodeProgress and COPY_COMMAND, one short line run on its own, copies it.
 */
export const CONSOLE_SNIPPET = `(async () => {
  const out = [];
  let skip = 0, total = 1;
  while (skip < total) {
    const res = await fetch("/graphql", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json", "x-csrftoken": (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || "" },
      body: JSON.stringify({
        query: "query($f:UserProgressQuestionListInput){userProgressQuestionList(filters:$f){totalNum questions{frontendId questionStatus}}}",
        variables: { f: { skip, limit: 500 } },
      }),
    });
    const j = await res.json();
    const d = (j.data || {}).userProgressQuestionList;
    if (!d || !d.questions || !d.questions.length) { if (!out.length) console.log("Nothing came back. Are you signed in to LeetCode in this tab?", j.errors || ""); break; }
    total = d.totalNum;
    d.questions.forEach((q) => out.push([Number(q.frontendId), q.questionStatus]));
    skip += d.questions.length;
  }
  if (!out.length) return;
  window.leetcodeProgress = JSON.stringify({ leetcodeProgress: out });
  console.log("Fetched " + out.length + " problems.");
  try { copy(window.leetcodeProgress); console.log("Copied. Paste them into the app."); }
  catch (e) { console.log("Now run this one line to copy them:  copy(leetcodeProgress)"); }
})();`;

/** The second command, only needed when the snippet says so. */
export const COPY_COMMAND = "copy(leetcodeProgress)";

export type ParsedSolved = { ok: true; solved: number[]; seen: number; statuses: Record<string, number> } | { ok: false; error: string };

const SOLVED_STATUS = /^(solved|ac|accepted|done)$/i;
const MAX_NUMBER = 99999;
const asNumber = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d{1,5}\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= MAX_NUMBER ? n : null;
};

/**
 * The numbers of the solved problems in what was pasted. Understands: the snippet's { leetcodeProgress: [[number, status], ...] },
 * LeetCode's own answer ({ data: { userProgressQuestionList: { questions: [{ frontendId, questionStatus }] } } }), a bare list of
 * numbers, and plain text with numbers in it. Entries with another status than solved (attempted, to do) are counted, not kept.
 */
export function parseSolvedPaste(text: string): ParsedSolved {
  const raw = text.trim();
  if (!raw) return { ok: false, error: "Paste what the console snippet copied (or a list of problem numbers) first." };

  const solved = new Set<number>();
  const statuses: Record<string, number> = {};
  let seen = 0;
  const note = (id: number | null, status: unknown) => {
    if (id === null) return;
    seen++;
    const s = typeof status === "string" ? status : status == null ? "none" : String(status);
    statuses[s] = (statuses[s] ?? 0) + 1;
    if (SOLVED_STATUS.test(s)) solved.add(id);
  };
  const visit = (v: unknown, depth = 0): void => {
    if (depth > 8 || v === null || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const item of v) {
        if (Array.isArray(item) && item.length === 2 && asNumber(item[0]) !== null && (typeof item[1] === "string" || item[1] === null)) note(asNumber(item[0]), item[1]);
        else if (asNumber(item) !== null && typeof item !== "object") {
          seen++;
          solved.add(asNumber(item)!);
        } else visit(item, depth + 1);
      }
      return;
    }
    const o = v as Record<string, unknown>;
    const id = asNumber(o.frontendId ?? o.questionFrontendId ?? o.frontendQuestionId);
    const status = o.questionStatus ?? o.status;
    if (id !== null && ("questionStatus" in o || typeof status === "string")) note(id, status);
    else for (const child of Object.values(o)) visit(child, depth + 1);
  };

  let parsed: unknown = undefined;
  try {
    parsed = JSON.parse(raw);
    if (typeof parsed === "string") parsed = JSON.parse(parsed); // copied from the console's quoted echo
  } catch {
    /* not JSON: read it as plain text below */
  }
  if (parsed !== undefined && parsed !== null && typeof parsed === "object") visit(parsed);
  else {
    // plain text (or a lone number, which is valid JSON too): every number in it is a problem
    for (const m of raw.matchAll(/\b\d{1,5}\b/g)) {
      const id = asNumber(m[0]);
      if (id !== null) {
        seen++;
        solved.add(id);
      }
    }
  }

  if (!seen) return { ok: false, error: "No problem numbers found in that text. Run the snippet in the console of a signed-in leetcode.com tab and paste what it copied." };
  if (!solved.size) {
    const list = Object.entries(statuses).map(([k, v]) => `${k}: ${v}`).join(", ");
    return { ok: false, error: `The list has ${seen} problems but none marked solved (${list}). Were you signed in to the right account?` };
  }
  return { ok: true, solved: [...solved].sort((a, b) => a - b), seen, statuses };
}
