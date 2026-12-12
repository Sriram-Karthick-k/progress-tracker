import { redirect } from "next/navigation";

// Contests are now Practice. This keeps an old bookmark or the last-visited route working.
export default function ContestRedirect() {
  redirect("/practice");
}
