// Writes content/lessons/HLD/url-shortener.json: a system design lesson (high level design) for a URL shortener.
// Every number in it (writes per second, storage, code length, how many reads reach the database) is computed here from
// the assumptions at the top, not typed, so the lesson cannot disagree with its own arithmetic.
// Run: npx tsx scripts/lessons/url-shortener.ts

import fs from "node:fs";
import path from "node:path";
import { LessonBuilder, chip, component, gone, link, packet, set, text } from "../../lib/lesson/build";
import { serializeLesson } from "../../lib/lesson/serialize";
import type { Lesson } from "../../lib/lesson/types";

/** The assumptions the whole design rests on. */
export const ASSUME = { newPerMonth: 100e6, readsPerWrite: 100, years: 5, bytesPerLink: 500, cacheHit: 0.9 };

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** A number written in base 62: digits, capitals and small letters. */
export function base62(n: number): string {
  if (n === 0) return "0";
  let out = "";
  for (let v = n; v > 0; v = Math.floor(v / 62)) out = ALPHABET[v % 62] + out;
  return out;
}

/** The back-of-the-envelope numbers. */
export function estimate(a = ASSUME) {
  const secondsPerMonth = 30 * 24 * 3600;
  const writes = a.newPerMonth / secondsPerMonth;
  const reads = writes * a.readsPerWrite;
  const links = a.newPerMonth * 12 * a.years;
  let codeLength = 1;
  while (Math.pow(62, codeLength) < links) codeLength++;
  return {
    writesPerSec: Math.round(writes / 10) * 10, // about 40
    readsPerSec: Math.round(reads / 500) * 500, // about 4000
    links, // 6 billion
    storageTB: Math.round((links * a.bytesPerLink) / 1e12), // 3
    codeLength, // 6
    combinations: Math.pow(62, codeLength), // 56 billion
    dbReadsPerSec: Math.round((reads * (1 - a.cacheHit)) / 100) * 100, // about 400
  };
}

const million = (n: number) => `${n / 1e6} million`;
const billion = (n: number) => `${Math.round(n / 1e9)} billion`;

export function buildUrlShortener(): Lesson {
  const e = estimate();
  const code = base62(1_000_000_000); // an example code, made from the number a server would hold
  const b = new LessonBuilder({
    id: "url-shortener",
    title: "Design a URL Shortener",
    summary: "High level design of a Bitly style service: the API, the numbers, and every part of the system, one by one.",
    chips: ["System design", "HLD", "Cache", "Sharding"],
    recap: [
      "Two calls: create a short link from a long one (a write), and redirect from a short code to the long link (a read). Redirects must be fast and no link may be lost.",
      `Assume ${ASSUME.newPerMonth / 1e6}M new links a month: about ${e.writesPerSec} writes and ${e.readsPerSec} redirects a second (${ASSUME.readsPerWrite} clicks per link), ${Math.round(e.links / 1e9)}B links in ${ASSUME.years} years, about ${e.storageTB} TB.`,
      `A code of ${e.codeLength} letters and digits (base 62) gives ${billion(e.combinations)} combinations, enough for ${billion(e.links)} links. An ID service hands each server blocks of unique numbers, so codes never collide.`,
      "Stateless app servers behind a load balancer: add servers as traffic grows.",
      `A cache in front of the database serves popular codes. With a ${Math.round(ASSUME.cacheHit * 100)} percent hit rate the database sees about ${e.dbReadsPerSec} reads a second.`,
      "Shard the database by a hash of the code so reads and writes spread evenly.",
      "Click events go through a queue to a worker, so analytics never slows a redirect.",
      "A permanent redirect saves traffic but hides clicks; a temporary one reaches us every time, so we can count them.",
    ],
  });

  // ---- what it does ------------------------------------------------------------------------------------------------------
  b.step(
    "We are designing a URL shortener, like Bitly. A user gives it a long link and gets back a short one. Opening the short link takes you to the long one.",
    component("user", "User", "client", 0, 1.5),
    component("app", "Shortener", "server", 3, 1.5, { sub: "app server", tone: "accent" }),
    link("u-app", "user", "app"),
    packet("p", "user", "long URL"),
    text("t1", "Make a short link from a long one", { tone: "accent" }),
    text("t2", "Open the short link, land on the long one"),
  );
  b.step("Creating is one call. The long link goes in.", set("p", { at: "app" }));
  b.step("A short code comes back, and that code is the short link.", set("p", { at: "user", label: "short code", tone: "good" }));
  b.step("Opening a short link is the second call. The code goes back to the service.", set("p", { at: "app", label: "short code", tone: "accent" }));
  b.step(
    "The service answers with a redirect to the long link, and the browser follows it. Every click is one redirect, so this is the call that must be fast.",
    set("p", { at: "user", label: "redirect", tone: "good" }),
  );

  // ---- goals and numbers -------------------------------------------------------------------------------------------------
  b.step(
    "So the goals are clear. Redirects must be fast. No link may ever be lost, because a lost link is a broken page. And codes should be short and hard to guess.",
    gone("p"),
    set("t1", { text: "Redirects in a few milliseconds", tone: "good" }),
    set("t2", { text: "Never lose a link", tone: "good" }),
    text("t3", "Short codes that are hard to guess", { tone: "good" }),
  );
  b.step(
    `Now the numbers. Assume ${million(ASSUME.newPerMonth)} new links a month. That is about ${e.writesPerSec} writes a second. People click far more than they create, say ${ASSUME.readsPerWrite} clicks per link, so about ${e.readsPerSec} redirects a second.`,
    gone("t1"),
    gone("t2"),
    gone("t3"),
    chip("c-new", "new", `${ASSUME.newPerMonth / 1e6}M/month`),
    chip("c-write", "writes", `${e.writesPerSec}/s`, { tone: "accent" }),
    chip("c-read", "reads", `${e.readsPerSec}/s`, { tone: "warn" }),
  );
  b.step(
    `Over ${ASSUME.years} years that is ${billion(e.links)} links. At about ${ASSUME.bytesPerLink} bytes each, ${e.storageTB} terabytes. A code of ${e.codeLength} letters and digits has ${billion(e.combinations)} combinations, so ${e.codeLength} characters are enough.`,
    chip("c-links", "links", `${Math.round(e.links / 1e9)}B`),
    chip("c-store", "storage", `${e.storageTB} TB`, { tone: "accent" }),
    chip("c-code", "code", `${e.codeLength} chars`, { tone: "good" }),
  );

  // ---- the design, one part at a time ------------------------------------------------------------------------------------
  b.step(
    `One server cannot take ${e.readsPerSec} requests a second. Put several identical servers behind a load balancer. They keep no state, so any of them can answer any request, and we add more when traffic grows.`,
    gone("c-new"),
    gone("c-write"),
    gone("c-read"),
    gone("c-links"),
    gone("c-store"),
    gone("c-code"),
    gone("u-app"),
    component("lb", "Load balancer", "balancer", 1.5, 1.5),
    link("u-lb", "user", "lb"),
    link("lb-app", "lb", "app"),
    set("app", { count: 3, sub: "stateless" }),
  );
  b.step(
    "Each link is a pair of a code and a long link, and we only ever look one up by its code. No joins, no queries, so a key value store or a sharded database fits well.",
    component("db", "Database", "database", 6, 1.5, { sub: "code to link", tone: "good" }),
    link("app-db", "app", "db"),
  );
  b.step(
    `Where does the code come from? From a number. A small ID service hands each server a block of numbers, so servers never wait on each other and numbers never repeat. The server writes the number in base sixty two, and the codes never collide.`,
    component("idgen", "ID service", "server", 3, 3, { sub: "number blocks" }),
    link("app-id", "app", "idgen", { dashed: true, label: "blocks of ids" }),
    text("t1", `1000000000 in base 62 is ${code}`, { tone: "accent" }),
  );

  // ---- a create, end to end ----------------------------------------------------------------------------------------------
  b.step("Follow a create. The request starts at the user.", gone("t1"), packet("w", "user", "long URL"));
  b.step(
    "It reaches a server through the load balancer. The server takes the next number from its block, turns it into a code, and stores the pair in the database.",
    set("w", { at: "db", label: "save", tone: "good" }),
  );
  b.step("The short link goes back to the user.", set("w", { at: "user", label: code, tone: "good" }));

  // ---- a read, end to end ------------------------------------------------------------------------------------------------
  b.step("Now a click. The short code travels to a server the same way.", gone("w"), packet("r", "user", `GET ${code}`));
  b.step("The server looks the code up in the database and finds the long link.", set("r", { at: "db", label: "lookup" }));
  b.step("Then it answers with a redirect.", set("r", { at: "user", label: "redirect", tone: "good" }));

  // ---- the cache ---------------------------------------------------------------------------------------------------------
  b.step(
    `But every click lands on the database. Most clicks hit a small set of popular links, so put a cache in front. If ${Math.round(ASSUME.cacheHit * 100)} percent of reads are hits, the database sees only about ${e.dbReadsPerSec} reads a second.`,
    gone("r"),
    gone("app-db"),
    component("cache", "Cache", "cache", 4.5, 1.5, { sub: "Redis", tone: "warn" }),
    link("app-cache", "app", "cache"),
    link("cache-db", "cache", "db"),
    packet("h", "user", `GET ${code}`),
    chip("c-hit", "hit rate", `${Math.round(ASSUME.cacheHit * 100)}%`, { tone: "good" }),
    chip("c-db", "db reads", `~${e.dbReadsPerSec}/s`, { tone: "accent" }),
  );
  b.step("A popular code is found in the cache and answered at once. The database is never touched.", set("h", { at: "cache", label: "hit", tone: "good" }));
  b.step("A rare code misses, so the request goes on to the database, and the answer is put in the cache for next time.", set("h", { at: "db", label: "miss", tone: "warn" }));

  // ---- analytics off the fast path ---------------------------------------------------------------------------------------
  b.step(
    "Counting clicks must not slow a redirect. So the server drops a small event on a queue and moves on. A worker reads the queue later and records the click in an analytics database.",
    gone("h"),
    gone("c-hit"),
    gone("c-db"),
    component("queue", "Click queue", "queue", 3, 0),
    component("worker", "Worker", "worker", 4.5, 0),
    component("adb", "Analytics DB", "database", 6, 0, { sub: "clicks" }),
    link("app-q", "app", "queue", { dashed: true, label: "click events" }),
    link("q-w", "queue", "worker", { dashed: true }),
    link("w-adb", "worker", "adb", { dashed: true }),
  );

  // ---- scaling the data --------------------------------------------------------------------------------------------------
  b.step(
    `${e.storageTB} terabytes will not live on one machine for long. Hash the code to choose one of several shards. Codes spread evenly, so every shard gets the same share of reads and writes.`,
    set("db", { count: 3, sub: "sharded by code" }),
  );

  // ---- trade offs and the recap ------------------------------------------------------------------------------------------
  b.step(
    "Two choices to mention. A permanent redirect is cached by the browser, so it saves us traffic but hides clicks. A temporary redirect sends every click to us, so we can count them. Expire unused links, and rate limit creates.",
    text("t1", "Permanent redirect: fewer hits, no click counts", { tone: "warn" }),
    text("t2", "Temporary redirect: every click reaches us", { tone: "good" }),
    text("t3", "Expire unused links, rate limit creates"),
  );
  b.step(
    "That is the design. A load balancer spreads traffic over stateless servers. An ID service makes unique codes. A cache absorbs most reads, a sharded database keeps the links, and a queue keeps analytics off the fast path.",
    gone("t1"),
    gone("t2"),
    gone("t3"),
    chip("f-write", "writes", `${e.writesPerSec}/s`, { tone: "accent" }),
    chip("f-read", "reads", `${e.readsPerSec}/s`, { tone: "warn" }),
    chip("f-db", "db reads", `~${e.dbReadsPerSec}/s`, { tone: "good" }),
    chip("f-store", "storage", `${e.storageTB} TB`, { tone: "accent" }),
  );

  return b.build();
}

if (require.main === module) {
  const lesson = buildUrlShortener();
  const file = path.join(__dirname, "..", "..", "content", "lessons", "HLD", `${lesson.id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serializeLesson(lesson));
  console.log(`wrote ${path.relative(process.cwd(), file)} (${lesson.steps.length} steps)`);
}
