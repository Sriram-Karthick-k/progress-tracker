import test from "node:test";
import assert from "node:assert/strict";
import { buildWorkspaceIndex } from "../../lib/server/searchIndex";
import { blindProblems, getSessions } from "../../lib/practice/practice";
import { readTree } from "../../lib/lesson/lessons";

// These read the real workspace (content/lessons, data/, content/practice) the way the palette does, so they check rules that
// must hold whatever is in it, not particular items.

test("search index: every hit can be opened and says what it is", () => {
  const { hits } = buildWorkspaceIndex();
  assert.ok(hits.length > 0);
  for (const h of hits) {
    assert.ok(h.title.trim() && h.sub.trim(), `${h.href} has a title and a line under it`);
    assert.match(h.href, /^\/[a-z]/, `${h.title} links inside the app`);
    assert.ok(["Videos", "Interview", "Practice", "Weekly Plan"].includes(h.group), `${h.group} is a known group`);
  }
});

test("search index: videos and folders from the lessons folder are in, with the two actions that make them", () => {
  const { hits } = buildWorkspaceIndex();
  const videos = hits.filter((h) => h.group === "Videos");
  const tree = readTree();
  for (const l of tree.lessons.filter((x) => x.lesson)) {
    const hit = videos.find((h) => h.href === `/lessons/${l.slug}`);
    assert.ok(hit, `${l.slug} is searchable`);
    assert.equal(hit.title, l.lesson!.title);
  }
  for (const f of tree.folders) assert.ok(videos.some((h) => h.href === `/lessons?folder=${encodeURIComponent(f)}`), `folder ${f} is searchable`);
  const generate = videos.find((h) => h.href === "/lessons?new=video");
  const folder = videos.find((h) => h.href === "/lessons?new=folder");
  assert.ok(generate?.body?.includes("generate video") && generate.body.includes("make a video"));
  assert.ok(folder?.body?.includes("new folder"));
});

test("search index: the other places are there too (interview, English practice)", () => {
  const { hits } = buildWorkspaceIndex();
  assert.ok(hits.some((h) => h.href === "/interview/new"));
  assert.ok(hits.some((h) => h.href === "/practice/english"));
});

test("search index: a DSA practice session that is not completed gives away none of its problems", () => {
  const sessions = getSessions();
  const { hits, blind } = buildWorkspaceIndex();
  assert.deepEqual([...blind].sort((a, b) => a - b), [...blindProblems(sessions)].sort((a, b) => a - b), "the blind numbers go to the palette too");
  const practice = hits.filter((h) => h.group === "Practice");
  for (const s of sessions.filter((x) => x.kind === "dsa" && !x.completedOn)) {
    const hit = practice.find((h) => h.href === `/practice/${s.n}`);
    assert.ok(hit, `session ${s.n} is searchable by its number`);
    const text = `${hit.title} ${hit.sub} ${hit.body ?? ""}`.toLowerCase();
    for (const item of s.items) {
      const t = item.title.trim().toLowerCase();
      if (t.length >= 4) assert.ok(!text.includes(t), `session ${s.n} must not reveal "${item.title}"`);
    }
  }
});
