import { NextRequest, NextResponse } from "next/server";
import { PROBLEMS } from "@/lib/problems/seed-data";
import { addSolved, readCatalogue } from "@/lib/problems/leetcodeSolved";
import { dsaSessions, getSessions } from "@/lib/practice/practice";

// GET /api/leetcode?u=<username>
//
// Reads your PUBLIC LeetCode profile and answers which of the problems in this app you have solved
// lately. The browser cannot ask LeetCode directly (it blocks other sites), so the server does it.
// No login and no cookie: this uses the same public data as your profile page, so it can only see
// your most recent accepted submissions (LeetCode returns at most 20), enough to keep up with what
// you solve day by day. It is an unofficial endpoint and LeetCode may change it.

export const dynamic = "force-dynamic";

const GRAPHQL = "https://leetcode.com/graphql";
const QUERY = `query($u: String!) {
  matchedUser(username: $u) { username submitStatsGlobal { acSubmissionNum { difficulty count } } }
  recentAcSubmissionList(username: $u, limit: 20) { titleSlug timestamp }
}`;

// problem URL slug -> problem id, e.g. "two-sum" -> "p-lc1"
const BY_SLUG = new Map<string, string>();
for (const p of PROBLEMS) {
  const slug = p.url.split("/problems/")[1]?.split("/")[0];
  if (slug) BY_SLUG.set(slug, p.id);
}

// the same answer is reused for a minute, so several tabs cannot hammer LeetCode
const cache = new Map<string, { at: number; body: unknown }>();
const CACHE_MS = 60_000;

const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function GET(req: NextRequest) {
  const username = (req.nextUrl.searchParams.get("u") || "").trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(username)) return fail("That is not a valid LeetCode username.", 400);

  const hit = cache.get(username.toLowerCase());
  if (hit && Date.now() - hit.at < CACHE_MS) return NextResponse.json(hit.body);

  let json: {
    data?: {
      matchedUser: { username: string; submitStatsGlobal: { acSubmissionNum: { difficulty: string; count: number }[] } } | null;
      recentAcSubmissionList: { titleSlug: string; timestamp: string }[] | null;
    };
    errors?: { message: string }[];
  };
  try {
    const res = await fetch(GRAPHQL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        referer: "https://leetcode.com/",
        origin: "https://leetcode.com",
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
      },
      body: JSON.stringify({ query: QUERY, variables: { u: username } }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return fail(`LeetCode answered HTTP ${res.status}. Try again in a few minutes.`, 502);
    json = await res.json();
  } catch {
    return fail("Could not reach LeetCode (offline, or it is slow right now).", 502);
  }

  const user = json.data?.matchedUser;
  if (!user) return fail(`LeetCode has no public profile named "${username}".`, 404);

  // practice problems that are not in the built-in list count as problems of this app too
  const bySlug = new Map(BY_SLUG);
  for (const s of dsaSessions(getSessions())) for (const p of s.items) if (p.slug && p.number && !bySlug.has(p.slug)) bySlug.set(p.slug, `p-lc${p.number}`);

  // every accepted submission is remembered in the solved ledger, in this app's list or not: LeetCode only ever shows the last 20,
  // so this is what lets the practice draw know about the problems you solved a while ago
  try {
    const numberOf = new Map<string, number>();
    for (const q of readCatalogue() ?? []) numberOf.set(q.slug, q.id);
    for (const [slug, id] of bySlug) numberOf.set(slug, Number(id.replace(/^p-lc/, "")));
    const when = new Map<number, number>();
    for (const s of json.data?.recentAcSubmissionList ?? []) {
      const n = numberOf.get(s.titleSlug);
      if (n) when.set(n, Math.max(when.get(n) ?? 0, Number(s.timestamp) * 1000));
    }
    addSolved(when.keys(), "sync", (n) => when.get(n) ?? Date.now());
  } catch {
    /* the ledger is a bonus: a sync never fails because of it */
  }

  // newest accepted submission per problem that exists in this app
  const newest = new Map<string, number>();
  let unmatched = 0;
  for (const s of json.data?.recentAcSubmissionList ?? []) {
    const id = bySlug.get(s.titleSlug);
    if (!id) {
      unmatched++;
      continue;
    }
    const ts = Number(s.timestamp) * 1000;
    if (ts > (newest.get(id) ?? 0)) newest.set(id, ts);
  }
  const count = (d: string) => user.submitStatsGlobal.acSubmissionNum.find((x) => x.difficulty === d)?.count ?? 0;

  const body = {
    ok: true,
    username: user.username,
    solved: { all: count("All"), easy: count("Easy"), medium: count("Medium"), hard: count("Hard") },
    accepted: [...newest].map(([id, ts]) => ({ id, ts })),
    unmatched, // recent accepted submissions of problems that are not in this app's list
  };
  cache.set(username.toLowerCase(), { at: Date.now(), body });
  return NextResponse.json(body);
}
