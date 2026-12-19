// Routes through a system diagram. A packet that changes `at` travels along the links from one component to the other,
// through the components between them; this finds that way. Pure, so the validator (can it get there?) and the video
// (where does it go?) agree.

type Edge = { from: string; to: string };

/** The shortest chain of components from `a` to `b` over the links (a link works in both directions), or null. */
export function route(links: Edge[], a: string, b: string): string[] | null {
  if (a === b) return [a];
  const next = new Map<string, string[]>();
  const add = (x: string, y: string) => next.set(x, [...(next.get(x) ?? []), y]);
  for (const l of links) {
    add(l.from, l.to);
    add(l.to, l.from);
  }
  const from = new Map<string, string>([[a, a]]);
  const queue = [a];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    for (const n of next.get(at) ?? []) {
      if (from.has(n)) continue;
      from.set(n, at);
      if (n === b) {
        const path = [b];
        while (path[0] !== a) path.unshift(from.get(path[0])!);
        return path;
      }
      queue.push(n);
    }
  }
  return null;
}
