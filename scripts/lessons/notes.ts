// Writes the notes (the README under the video) of lessons that have none, with your own claude. Run: npm run lessons:notes
//   npm run lessons:notes                 every lesson without notes
//   npm run lessons:notes -- <id> <id>    those lessons, again if they have notes already
// The same code as the "Write the notes" button (lib/lesson/lessonNotesGen.ts), one lesson at a time.
import fs from "node:fs";
import path from "node:path";
import { claudeAsk } from "../../lib/claude/claudeAsk";
import { LESSONS_DIR, listLessons } from "../../lib/lesson/lessons";
import { readNotes, saveNotes } from "../../lib/lesson/lessonNotes";
import { checkWithMermaid, makeNotes } from "../../lib/lesson/lessonNotesGen";

async function main() {
  const guide = fs.readFileSync(path.join(LESSONS_DIR, "AUTHORING-NOTES.md"), "utf8");
  const wanted = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const todo = listLessons().filter((l) => l.lesson && (wanted.length ? wanted.includes(l.slug) : readNotes(l.slug) === null));
  if (!todo.length) {
    console.log(wanted.length ? "No lesson has that id." : "Every lesson has notes already.");
    process.exit(0);
  }

  let failed = 0;
  for (const { slug, lesson } of todo) {
    const t0 = Date.now();
    console.log(`\n${slug}: ${lesson!.steps.length} steps`);
    const r = await makeNotes({
      lesson: lesson!,
      guide,
      ask: (prompt) => claudeAsk(prompt, { maxMinutes: 12, effort: "medium" }),
      check: checkWithMermaid,
      onStep: (label) => console.log(`  ${label}`),
    });
    if (!r.ok) {
      failed++;
      console.log(`  FAILED: ${r.error}`);
      continue;
    }
    const saved = saveNotes(slug, r.markdown);
    if (!saved.ok) {
      failed++;
      console.log(`  FAILED: ${saved.error}`);
      continue;
    }
    console.log(`  saved: ${r.markdown.split("\n").length} lines, ${r.diagrams} diagrams${r.dropped ? `, ${r.dropped} left out` : ""}${r.unchecked ? ", diagrams NOT checked" : ""} (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  process.exit(failed ? 1 : 0); // claudeAsk leaves a timer that would keep the process alive for minutes
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
