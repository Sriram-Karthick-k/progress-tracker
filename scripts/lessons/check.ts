// Checks every lesson in content/lessons against the format. Run: npm run lessons:check
import { listLessons } from "../../lib/lesson/lessons";

let bad = 0;
for (const { slug, folder, lesson, errors } of listLessons()) {
  const where = `${folder ? `${folder}/` : ""}${slug}`;
  if (lesson) console.log(`ok    ${where} (${lesson.steps.length} steps)`);
  else {
    bad++;
    console.log(`FAIL  ${where}`);
    errors.forEach((e) => console.log(`        - ${e}`));
  }
}
process.exit(bad ? 1 : 0);
