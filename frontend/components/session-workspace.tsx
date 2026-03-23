"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowUp, FileText, Loader2, WifiOff } from "lucide-react";

import { useChat } from "@/hooks/use-chat";
import { api } from "@/lib/api";
import type { ChatMessage, DocumentRecord, SessionDetail } from "@/lib/types";
import { useChatStore } from "@/store/use-chat-store";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { extractErrorMessage } from "@/lib/errors";

type SessionWorkspaceProps = {
  sessionId: string;
};

function buildLatestTurn(messages: ChatMessage[]) {
  const latestHuman = [...messages].reverse().find((message) => message.role === "human");
  const latestAi = [...messages].reverse().find((message) => message.role === "ai");

  return {
    question: latestHuman?.content ?? "",
    answer: latestAi?.content ?? "",
  };
}

export function SessionWorkspace({ sessionId }: SessionWorkspaceProps) {
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentQuestion = useChatStore((state) => state.currentQuestion);
  const streamedAnswer = useChatStore((state) => state.streamedAnswer);
  const sources = useChatStore((state) => state.sources);
  const isStreaming = useChatStore((state) => state.isStreaming);
  const streamError = useChatStore((state) => state.error);
  const resetChat = useChatStore((state) => state.reset);

  const fetchWorkspace = useCallback(async () => {
    try {
      const [sessionResponse, historyResponse] = await Promise.all([
        api.get<SessionDetail>(`/sessions/${sessionId}`),
        api.get<ChatMessage[]>(`/sessions/${sessionId}/chat/history`),
      ]);
      setSession(sessionResponse.data);
      setHistory(historyResponse.data);
      setError(null);
    } catch (loadError) {
      setError(extractErrorMessage(loadError, "Failed to load the session."));
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  const { submitQuestion } = useChat(sessionId, {
    onComplete: fetchWorkspace,
  });

  useEffect(() => {
    resetChat();
    void fetchWorkspace();
    return () => resetChat();
  }, [fetchWorkspace, resetChat, sessionId]);

  useEffect(() => {
    if (!session?.documents.some((document) => document.status === "processing")) {
      return;
    }

    const interval = window.setInterval(() => {
      void fetchWorkspace();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [fetchWorkspace, session]);

  const latestTurn = buildLatestTurn(history);
  const displayedQuestion = currentQuestion || latestTurn.question;
  const displayedAnswer = streamedAnswer || latestTurn.answer;
  const canAsk = Boolean(session?.documents.some((document) => document.status === "ready"));

  const FILE_START_Y = 28;
  const FILE_ROW_GAP = 56;
  const FILE_HEIGHT = 44;
  const CHUNK_HEIGHT = 16;
  const CHUNK_OFFSETS = [-6, 14, 34];
  const CONNECTOR_START_X = 480;
  const CONNECTOR_END_X = 660;
  const CONNECTOR_CONTROL_X = 560;
  const panelDocuments = session?.documents ?? [];
  const panelHeight = Math.max(320, FILE_START_Y + Math.max(panelDocuments.length, 1) * FILE_ROW_GAP + 32);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || !canAsk || isStreaming) {
      return;
    }

    const nextQuestion = question.trim();
    setQuestion("");
    await submitQuestion(nextQuestion);
  }

  return (
    <motion.main
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="h-screen w-full px-4 py-4 md:px-6 md:py-5"
    >
      {loading ? (
        <Card className="glass flex min-h-[28rem] items-center justify-center border-white/10 bg-transparent">
          <div className="inline-flex items-center gap-2 text-white/60">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading session workspace...
          </div>
        </Card>
      ) : null}

      {!loading && error ? (
        <Alert>
          <AlertTitle>Workspace unavailable</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {!loading && !error && session ? (
        <div className="grid h-full grid-cols-1 gap-4 xl:grid-cols-[40vw_1fr]">
          <Card className="glass relative flex min-h-[42rem] flex-col overflow-hidden border-white/10 bg-transparent p-6">
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-[0.24em] text-white/55">Uploaded Files</p>
              <p className="text-sm text-white/75">{session.title}</p>
            </div>

            <div className="relative mt-4 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <p className="absolute right-4 top-4 text-[11px] uppercase tracking-[0.2em] text-white/45">Chunked Files</p>

              <ScrollArea className="h-[65%] pr-2">
                <div className="relative" style={{ height: `${panelHeight}px` }}>
                  {panelDocuments.length === 0 ? (
                    <p className="px-2 pt-2 text-sm text-white/55">No documents uploaded yet.</p>
                  ) : null}

                  {panelDocuments.map((document, index) => {
                    const fileTop = FILE_START_Y + index * FILE_ROW_GAP;

                    return (
                      <div
                        key={document.id}
                        className="glass absolute left-[4%] flex h-11 w-[44%] items-center gap-2 rounded-full px-3"
                        style={{ top: `${fileTop}px` }}
                      >
                        <FileText className="h-4 w-4 shrink-0 text-primary" />
                        <span className="truncate text-sm text-white">{document.file_name}</span>
                      </div>
                    );
                  })}

                  {panelDocuments.flatMap((document, index) => {
                    const fileTop = FILE_START_Y + index * FILE_ROW_GAP;

                    return CHUNK_OFFSETS.map((offset, chunkIndex) => (
                      <div
                        key={`${document.id}-chunk-${chunkIndex}`}
                        className="absolute left-[66%] h-4 w-[24%] rounded-lg border border-white/15 bg-white/[0.08]"
                        style={{ top: `${fileTop + offset}px` }}
                      />
                    ));
                  })}

                  {panelDocuments.length > 0 ? (
                    <svg
                      className="pointer-events-none absolute inset-0 h-full w-full"
                      viewBox={`0 0 1000 ${panelHeight}`}
                      fill="none"
                      preserveAspectRatio="none"
                    >
                      <defs>
                        <marker id="chunk-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                          <path d="M0,0 L8,4 L0,8 z" fill="rgba(124,92,252,0.82)" />
                        </marker>
                      </defs>
                      {panelDocuments.flatMap((document, index) => {
                        const fileTop = FILE_START_Y + index * FILE_ROW_GAP;
                        const fileCenterY = fileTop + FILE_HEIGHT / 2;

                        return CHUNK_OFFSETS.map((offset, chunkIndex) => {
                          const chunkCenterY = fileTop + offset + CHUNK_HEIGHT / 2;
                          const controlY = fileCenterY + (chunkIndex - 1) * 24;

                          return (
                            <path
                              key={`${document.id}-connector-${chunkIndex}`}
                              d={`M ${CONNECTOR_START_X} ${fileCenterY} Q ${CONNECTOR_CONTROL_X} ${controlY}, ${CONNECTOR_END_X} ${chunkCenterY}`}
                              className="connector-dashed"
                              stroke="rgba(124,92,252,0.72)"
                              strokeWidth="1.9"
                              markerEnd="url(#chunk-arrow)"
                            />
                          );
                        });
                      })}
                    </svg>
                  ) : null}
                </div>
              </ScrollArea>

              <form className="absolute bottom-4 left-4 right-4" onSubmit={handleSubmit}>
                <div className="glass relative rounded-full border-white/15 px-3 py-2">
                  <Input
                    className="h-9 border-0 bg-transparent pr-14 text-white placeholder:text-white/45 focus-visible:ring-0"
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    placeholder={canAsk ? "Ask your Doubt......" : "Upload and process a file first"}
                    disabled={!canAsk || isStreaming}
                  />
                  <Button
                    type="submit"
                    size="icon"
                    className="btn-gradient absolute right-2 top-1/2 h-9 w-9 -translate-y-1/2 rounded-full"
                    disabled={!question.trim() || !canAsk || isStreaming}
                  >
                    {isStreaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                  </Button>
                </div>
              </form>
            </div>
          </Card>

          <Card className="glass flex min-h-[42rem] flex-col border-white/10 bg-transparent p-6">
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-[0.24em] text-white/55">User Prompt</p>
              <Input
                readOnly
                value={displayedQuestion || "Ask a question to start the streaming session."}
                className="h-12 rounded-full border-white/15 bg-white/[0.03] text-white"
              />
            </div>

            <div className="mt-4 flex-1 space-y-3">
              <p className="text-xs uppercase tracking-[0.24em] text-white/55">LLM Response</p>
              <ScrollArea className="glass h-[calc(100vh-13rem)] rounded-2xl border-white/12 p-5 shadow-[inset_0_0_24px_rgba(124,92,252,0.08)]">
                {isStreaming ? (
                  <div className="space-y-3 py-1">
                    <Skeleton className="h-4 w-[92%] bg-white/12" />
                    <Skeleton className="h-4 w-[85%] bg-white/12" />
                    <Skeleton className="h-4 w-[76%] bg-white/12" />
                    <Skeleton className="h-4 w-[88%] bg-white/12" />
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap text-sm leading-7 text-white/90">
                    {displayedAnswer || "The latest answer will appear here once the stream begins."}
                  </p>
                )}

                {sources.length > 0 ? (
                  <div className="mt-5 flex flex-wrap gap-2">
                    {sources.map((source) => (
                      <span
                        key={source}
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.03] px-3 py-1 text-xs text-white/75"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {source}
                      </span>
                    ))}
                  </div>
                ) : null}

                {streamError ? (
                  <Card className="glass mt-4 border-red-400/30 bg-red-500/10 p-4">
                    <div className="flex items-center gap-3 text-red-100">
                      <WifiOff className="h-4 w-4 shrink-0" />
                      <p className="text-sm">Could not reach the AI service. Please check your backend connection.</p>
                    </div>
                  </Card>
                ) : null}
              </ScrollArea>
            </div>
          </Card>
        </div>
      ) : null}
    </motion.main>
  );
}
