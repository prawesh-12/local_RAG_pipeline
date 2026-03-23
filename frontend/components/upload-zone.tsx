"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useDropzone } from "react-dropzone";
import { FileUp, Loader2, RefreshCcw } from "lucide-react";

import { AppFrame } from "@/components/app-frame";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { extractErrorMessage } from "@/lib/errors";
import type { DocumentRecord, SessionDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

type UploadZoneProps = {
  sessionId: string;
};

export function UploadZone({ sessionId }: UploadZoneProps) {
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadedDocument, setUploadedDocument] = useState<DocumentRecord | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const loadSession = useCallback(async () => {
    setIsSessionLoading(true);
    setLoadError(null);
    try {
      const response = await api.get<SessionDetail>(`/sessions/${sessionId}`);
      setSession(response.data);
    } catch (sessionError) {
      setLoadError(extractErrorMessage(sessionError, "Failed to load the session."));
    } finally {
      setIsSessionLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  async function uploadFile(file: File) {
    setPendingFile(file);
    setError(null);
    setUploadedDocument(null);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await api.post<DocumentRecord>(`/sessions/${sessionId}/documents/upload`, formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });
      setUploadedDocument(response.data);
      await loadSession();
    } catch (uploadError) {
      setError(extractErrorMessage(uploadError, "Upload failed."));
    } finally {
      setIsUploading(false);
    }
  }

  const dropzone = useDropzone({
    accept: {
      "application/pdf": [".pdf"],
    },
    multiple: false,
    disabled: isUploading || isSessionLoading || Boolean(loadError),
    onDropAccepted: (files) => {
      const [file] = files;
      if (file) {
        void uploadFile(file);
      }
    },
    onDropRejected: () => {
      setError("Only PDF files are supported.");
    },
  });

  return (
    <AppFrame
      eyebrow="Upload Files"
      title={session?.title ?? "Upload PDF"}
      subtitle="Drop a PDF into the session. The backend processes the file synchronously, so the loader stays active until chunking and embedding complete."
    >
      <Card className="mx-auto max-w-3xl border-border/70">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle>Upload Files</CardTitle>
              <CardDescription>Accepts PDF files only.</CardDescription>
            </div>
            {isSessionLoading ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : null}
            {!isSessionLoading && session ? <Badge variant="outline">{session.section_type}</Badge> : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {loadError ? (
            <Alert>
              <AlertTitle>Session load failed</AlertTitle>
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          ) : null}

          {loadError ? (
            <Button variant="outline" onClick={() => void loadSession()} disabled={isSessionLoading}>
              {isSessionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCcw className="h-4 w-4" />}
              Retry loading session
            </Button>
          ) : null}

          <div
            {...dropzone.getRootProps()}
            className={cn(
              "flex min-h-72 cursor-pointer flex-col items-center justify-center rounded-[1.8rem] border border-dashed border-border bg-background/70 text-center transition",
              dropzone.isDragActive && "border-primary bg-accent/40",
              isUploading && "cursor-wait opacity-80",
              (isSessionLoading || Boolean(loadError)) && "cursor-not-allowed opacity-80"
            )}
          >
            <input {...dropzone.getInputProps()} />
            {isSessionLoading ? (
              <>
                <Loader2 className="mb-4 h-12 w-12 animate-spin text-primary" />
                <p className="font-display text-2xl tracking-[0.08em] text-primary">Loading session...</p>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  Preparing the upload workspace for this session.
                </p>
              </>
            ) : isUploading ? (
              <>
                <Loader2 className="mb-4 h-12 w-12 animate-spin text-primary" />
                <p className="font-display text-2xl tracking-[0.08em] text-primary">Processing your PDF...</p>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  The loader stays here until the backend finishes chunking and embedding.
                </p>
              </>
            ) : (
              <>
                <FileUp className="mb-4 h-12 w-12 text-primary" />
                <p className="font-display text-2xl tracking-[0.08em] text-primary">Drop PDF Here</p>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  Drag and drop a PDF, or click to browse your local files.
                </p>
              </>
            )}
          </div>

          {error ? (
            <Alert>
              <AlertTitle>Upload failed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {error && pendingFile ? (
            <Button variant="outline" onClick={() => void uploadFile(pendingFile)} disabled={isUploading}>
              {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCcw className="h-4 w-4" />}
              Retry upload
            </Button>
          ) : null}

          {uploadedDocument ? (
            <div className="rounded-2xl border border-border/70 bg-background/70 p-5">
              <p className="font-display text-xl tracking-[0.08em] text-primary">Upload complete</p>
              <p className="mt-2 text-sm text-muted-foreground">
                {uploadedDocument.file_name} processed with {uploadedDocument.chunk_count ?? 0} chunks.
              </p>
              <Button asChild className="mt-4">
                <Link href={`/sessions/${sessionId}`}>Start Asking Questions</Link>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </AppFrame>
  );
}
