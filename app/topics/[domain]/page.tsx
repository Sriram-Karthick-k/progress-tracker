import { redirect } from "next/navigation";

export default function TopicDomainMoved({ params }: { params: { domain: string } }) {
  redirect(`/resources/${params.domain}`);
}
