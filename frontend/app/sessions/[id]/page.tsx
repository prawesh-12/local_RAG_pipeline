import { SessionWorkspace } from "@/components/session-workspace";
import { redirect } from "next/navigation";

export default function SessionPage({ params }: { params: { id: string } }) {
  if (!params.id || !params.id.trim()) {
    redirect("/dashboard");
  }
  return <SessionWorkspace sessionId={params.id} />;
}
