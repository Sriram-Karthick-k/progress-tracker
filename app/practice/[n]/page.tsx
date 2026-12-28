import { notFound } from "next/navigation";
import { DesignSession } from "@/components/practice/DesignSession";
import { DsaSession } from "@/components/practice/DsaSession";
import { MysqlWorkspace } from "@/components/practice/MysqlWorkspace";
import { renderMarkdown } from "@/lib/notes";
import { getSessions, solvedBefore } from "@/lib/practice";
import { drafts, reviewsOf, works } from "@/lib/practiceAnswers";
import { publicSession } from "@/lib/practiceParse";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { n: string } }): Metadata {
  return { title: `Practice ${params.n}` };
}

export const dynamic = "force-dynamic";

export default async function PracticeSessionPage({ params }: { params: { n: string } }) {
  const n = Number(params.n);
  const all = getSessions();
  const found = Number.isInteger(n) ? all.find((s) => s.n === n) : undefined;
  if (!found) notFound();
  const session = publicSession(found); // a MySQL task's schema and reference query, and a design task's rubric, never reach the browser
  const prev = [...all].reverse().find((s) => s.n < n)?.n ?? null;
  const next = all.find((s) => s.n > n)?.n ?? null;
  if (session.kind === "dsa") return <DsaSession session={session} prev={prev} next={next} solvedBefore={solvedBefore(session.items.flatMap((p) => (p.number ? [p.number] : [])))} />;

  // the statements are markdown: render them the way the Notebook does
  const statements: Record<string, string> = {};
  for (const t of session.items) statements[t.q] = (await renderMarkdown(t.statement)).html;
  if (session.kind === "mysql") return <MysqlWorkspace session={session} statements={statements} drafts={drafts(n)} reviews={reviewsOf(n)} prev={prev} next={next} />;
  return <DesignSession session={session} statements={statements} work={works(n)} reviews={reviewsOf(n)} prev={prev} next={next} />;
}
