import { SessionWorkspace } from "@/components/session-workspace";

export default function SessionAliasPage({ params }: { params: { id: string } }) {
    return <SessionWorkspace sessionId={params.id} />;
}
