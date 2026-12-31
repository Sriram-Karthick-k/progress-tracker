// A Notebook note can be flagged for revisit like a problem or a topic. The flag is stored in the same
// progress store (content/progress.json) under the id "n-<slug>", e.g. "n-concurrency/volatile".
// Pure on purpose: client components and the activity feed import it.

const PREFIX = "n-";

export const noteProgressId = (slug: string[]) => PREFIX + slug.join("/");

export const isNoteId = (id: string) => id.startsWith(PREFIX) && id.length > PREFIX.length;

export const noteSlugFromId = (id: string) => id.slice(PREFIX.length).split("/");

export const noteHref = (slug: string[]) => `/notebook/${slug.join("/")}`;

const humanize = (name: string) => name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** A readable name for a note id when its real title is not at hand (the activity log). */
export function noteLabelFromId(id: string): { label: string; sub: string } {
  const slug = noteSlugFromId(id);
  return { label: humanize(slug[slug.length - 1] ?? id), sub: slug.slice(0, -1).map(humanize).join(" / ") };
}
