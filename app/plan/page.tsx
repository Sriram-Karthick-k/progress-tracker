import { PlanView } from "@/components/plan/PlanView";
import { listWeeks, readPlan, readSettings } from "@/lib/plan";
import { getSessions, nextSessionNumber } from "@/lib/practice";
import { dateString, isDateString, mondayOf } from "@/lib/planParse";
import { publicSession } from "@/lib/practiceParse";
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
      sessions={getSessions().map(publicSession)}
      next={nextSessionNumber()}
      settings={readSettings()}
    />
  );
}
