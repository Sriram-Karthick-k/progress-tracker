import { PlanView } from "@/components/plan/PlanView";
import { listWeeks, readPlan, readSettings } from "@/lib/plan/plan";
import { browserSessions, getSessions, nextSessionNumber } from "@/lib/practice/practice";
import { dateString, isDateString, mondayOf } from "@/lib/plan/planParse";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Weekly Plan" };

// Plans are files (content/plans/<monday>.json), read fresh on every request.
export const dynamic = "force-dynamic";

export default function PlanPage({ searchParams }: { searchParams: { week?: string } }) {
  const today = dateString(new Date());
  const asked = searchParams.week;
  const week = isDateString(asked) ? mondayOf(asked) : mondayOf(today);
  return (
    <PlanView
      week={week}
      plan={readPlan(week)}
      today={today}
      weeks={listWeeks()}
      sessions={browserSessions(getSessions())}
      next={nextSessionNumber()}
      settings={readSettings()}
    />
  );
}
