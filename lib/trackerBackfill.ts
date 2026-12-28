// When a problem in the solved ledger should be marked Done in the tracker. Pure, so the rule is tested (no React, no files).
//
// The ledger remembers when it first handed a problem to the tracker (`handedAt`, 0 = never). The rule:
//   - only a To do / Attempted / missing problem changes (Done stays, and Learning is a state you chose);
//   - never handed over: mark it Done;
//   - handed over before: mark it Done again ONLY if nothing has touched it since (touched <= handedAt). That repairs a handover another
//     tab wiped by saving its older copy of your progress (the app keeps one whole copy per tab), and still respects you: a status you
//     change by hand afterwards is stamped with the time you did it, which is later than the handover, so it is never put back.

export function needsDone(entry: { status?: string; touched?: number } | undefined, handedAt = 0): boolean {
  const status = entry?.status ?? "TODO";
  if (status !== "TODO" && status !== "ATTEMPTED") return false;
  return handedAt === 0 || (entry?.touched ?? 0) <= handedAt;
}
