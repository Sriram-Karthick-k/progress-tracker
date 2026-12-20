import { InterviewHub } from "@/components/interview/InterviewHub";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Interview" };

export default function InterviewPage() {
  return <InterviewHub />;
}
