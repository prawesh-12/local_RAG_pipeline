import { UploadZone } from "@/components/upload-zone";

export default function UploadPage({ params }: { params: { id: string } }) {
  return <UploadZone sessionId={params.id} />;
}
