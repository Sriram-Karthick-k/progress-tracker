// Fills a prompt text. Pure (no imports, no files), so the server, the browser and scripts/practice-tools.mjs all use it.
//
// The prompts the app sends to Claude are plain files in content/prompts/ (practice/generate.md ...). A file holds only the prompt text,
// so you can read and edit every word. Inside a prompt:
//   // a note              a line that starts with // is never sent
//   ${name}                replaced by the value the app gives for `name`; a name the app does not give is an error, never sent as it is
//   ?name text             the line (without ?name) is sent only when the value of `name` is not empty
//   ?!name text            ... only when it is empty
//   ?name=a|b text         ... only when the value is a or b   (?name!=a|b: only when it is neither)
//   {?name text}           the same inside a line: the text is kept only when the condition holds (the text has no { or } except ${name})
// A line that comes out empty right after an empty line is dropped, so a left-out part never leaves a double gap.
// A file of wording for the parts the code builds from data is one `key: text` per line (labelsOf).

export type PromptValues = Record<string, string | number | null | undefined>;

const COND = String.raw`(!?)(\w+)(?:(!?=)([^\s}]*))?`;
const LINE = new RegExp(String.raw`^\?${COND}[ \t]+(.*)$`);
const INLINE = new RegExp(String.raw`\{\?${COND}[ \t]((?:\$\{\w+\}|[^{}])*)\}`, "g");

export function fillPrompt(template: string, values: PromptValues, opts: { join?: boolean } = {}): string {
  const text = (name: string) => (values[name] === undefined || values[name] === null ? "" : String(values[name]));
  const holds = (not: string, name: string, op: string | undefined, wanted: string | undefined): boolean => {
    if (!(name in values)) throw new Error(`a condition uses ?${name}, which is not one of the values of this prompt (${Object.keys(values).join(", ")})`);
    const v = text(name);
    const yes = op === undefined ? v !== "" : (wanted ?? "").split("|").includes(v) === (op === "=");
    return not ? !yes : yes;
  };
  const out: string[] = [];
  for (const raw of template.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*\/\//.test(raw)) continue;
    let line = raw;
    const cond = line.match(LINE);
    if (cond) {
      if (!holds(cond[1], cond[2], cond[3], cond[4])) continue;
      line = cond[5];
    }
    line = line.replace(INLINE, (_, not: string, name: string, op: string | undefined, wanted: string | undefined, inner: string) => (holds(not, name, op, wanted) ? inner : ""));
    const done = line.replace(/\$\{(\w+)\}/g, (_, name: string) => {
      if (!(name in values)) throw new Error(`the prompt uses \${${name}}, which is not one of its values (${Object.keys(values).join(", ")})`);
      return text(name);
    });
    if (done === "" && out[out.length - 1] === "") continue;
    out.push(done);
  }
  // join: the lines become one paragraph (a prompt passed on a command line stays on one line). Otherwise the lines stay as they are.
  return opts.join ? out.map((s) => s.trim()).filter(Boolean).join(" ") : out.join("\n").replace(/^\n+|\n+$/g, "");
}

/** A list as "- item" lines (at most `max` of them), or "" when there is none: the value of a prompt's list. */
export const bullets = (items: readonly string[] | null | undefined, max = Number.MAX_SAFE_INTEGER): string => (items?.length ? items.slice(0, max).map((s) => `- ${s}`).join("\n") : "");

/** The `key: text` lines of a file. Asking for a key that is not there is an error, never "undefined" in a prompt. */
export function labelsOf(text: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const line of text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    const m = line.match(/^([A-Za-z]\w*):[ \t]+(.*)$/);
    if (m) map[m[1]] = m[2].trim();
  }
  return new Proxy(map, {
    get(target, key) {
      if (typeof key === "string" && !(key in target) && key !== "then" && key !== "toJSON") throw new Error(`the file has no label "${key}" (it has: ${Object.keys(target).join(", ")})`);
      return Reflect.get(target, key);
    },
  });
}
