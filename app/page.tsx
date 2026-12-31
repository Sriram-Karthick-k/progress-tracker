import { listNotes } from "@/lib/notes/notes";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboard" };

// The flagged Notebook notes need their titles, and notes change on disk after the build.
export const dynamic = "force-dynamic";

export default function Dashboard() {
  return <DashboardClient notes={listNotes()} />;
}
