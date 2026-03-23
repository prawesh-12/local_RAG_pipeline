import { SessionWorkspace } from "@/components/session-workspace";

export default function SessionPage({ params }: { params: { id: string } }) {
  return <SessionWorkspace sessionId={params.id} />;
}
