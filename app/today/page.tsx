import { redirect } from "next/navigation";

// Study Today became the Weekly Plan. The old address stays so a saved "last page" or bookmark still lands somewhere.
export default function TodayPage() {
  redirect("/plan");
}
