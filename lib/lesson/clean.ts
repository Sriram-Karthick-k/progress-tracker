// Making a lesson usable instead of refusing it. A model's slide may have something in it that must not be there (a script, an image from the
// web), words the voice cannot read ("a < b") or an animation that is not quite right. None of that is worth another trip to the model, so
// each is put right here: the unsafe part is cut out, the symbols become words, and the rest is left alone. Pure.

import { ALLOWED_TAGS, DEFS_ALLOWED_TAGS } from "./slide";

/** The markup with everything removed that could run code or load something from outside; the rest stays exactly as it was. */
export function cleanMarkup(html: string, kind: "slide" | "defs" | "style" = "slide"): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, "");
  if (kind === "style") s = s.replace(/<[^>]*>/g, "");
  else {
    // elements that carry code or content from elsewhere go with their insides
    s = s.replace(/<(script|iframe|object|embed|frameset|applet|noscript|audio|video|canvas)\b[\s\S]*?<\/\1\s*>/gi, "");
    // any other tag that is not allowed is dropped and its text stays
    const allowed = kind === "defs" ? DEFS_ALLOWED_TAGS : ALLOWED_TAGS;
    s = s.replace(/<\/?([a-zA-Z][\w:.-]*)\b[^>]*>/g, (m, name: string) => (allowed.has(name.toLowerCase()) ? m : ""));
    s = s.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    s = s.replace(/\s(href|xlink:href|src|srcset|action|formaction|poster|background|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, _n: string, a?: string, b?: string, c?: string) => ((a ?? b ?? c ?? "").trim().startsWith("#") ? m : ""));
  }
  s = s.replace(/@import[^;]*;?/gi, "").replace(/@font-face\s*\{[^}]*\}/gi, "");
  s = s.replace(/url\(\s*(?!["']?#)[^)]*\)/gi, "none");
  s = s.replace(/expression\s*\([^)]*\)|behavior\s*:[^;"}]*|-moz-binding\s*:[^;"}]*|javascript\s*:/gi, "");
  return s;
}

const WORDS: Record<string, string> = { "=": " equals ", "<": " is less than ", ">": " is greater than ", "×": " times ", "*": " times ", "÷": " divided by ", "&": " and ", "+": " plus " };

/** What is said aloud: the symbols the voice reads badly become words (or a space), the spacing is tidied, and it is cut at the last full sentence that fits. */
export function speakable(text: string, max = 280): string {
  let s = text.replace(/[=<>×*÷&]/g, (c) => WORDS[c]).replace(/\s\+\s/g, " plus ");
  s = s.replace(/[`\\{}[\]_|#~^/]/g, " ").replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (end > max * 0.4) return cut.slice(0, end + 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "") + ".";
}

/** A slug from whatever the model wrote as an id. */
export const slugOf = (id: unknown, fallback = "lesson"): string => {
  const s = String(id ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56).replace(/-+$/g, "");
  return s || fallback;
};

/** A text cut to a length at a word. */
export function cutAt(text: unknown, max: number): string {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space >= max * 0.6 ? space : cut.length)}…`;
}
