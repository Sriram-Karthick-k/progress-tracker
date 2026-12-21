// A small reader of markup: the tags of a piece of HTML with their attributes (names lower-cased). Enough to check ids, connectors and the
// cast of a slide; not a full HTML parser. Pure.

/** The tags of some markup with their attributes (names lower-cased): enough to check ids and connectors, not a full HTML parser. */
export type Tag = { name: string; attrs: Record<string, string> };

export function tagsOf(html: string): Tag[] {
  const out: Tag[] = [];
  for (const m of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g)) {
    const attrs: Record<string, string> = {};
    for (const a of m[2].matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    out.push({ name: m[1].toLowerCase(), attrs });
  }
  return out;
}
