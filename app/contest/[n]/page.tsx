import { redirect } from "next/navigation";

export default function ContestSessionRedirect({ params }: { params: { n: string } }) {
  redirect(`/practice/${Number(params.n) || ""}`);
}
