import { redirect } from "next/navigation";

// Topics became Resources: one tab, one card per subject.
export default function TopicsMoved() {
  redirect("/resources");
}
