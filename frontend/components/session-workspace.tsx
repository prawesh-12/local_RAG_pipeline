"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, FileText, Loader2, WifiOff } from "lucide-react";

import { useChat } from "@/hooks/use-chat";
import { api } from "@/lib/api";
import type { ChatMessage, DocumentRecord, SessionDetail, SessionSummary } from "@/lib/types";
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

type ChunkRecord = {
  id: string;
  session_id: string;
  file_id: string;
  chunk_index: number;
  content: string;
  token_count: number;
  created_at: string;
};

type ConnectorPath = {
  id: string;
  d: string;
  dimmed: boolean;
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
  const [chunksByFile, setChunksByFile] = useState<Record<string, ChunkRecord[]>>({});
  const [chunkLoadingByFile, setChunkLoadingByFile] = useState<Record<string, boolean>>({});
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [connectorPaths, setConnectorPaths] = useState<ConnectorPath[]>([]);
  const [diagramHeight, setDiagramHeight] = useState(0);

  const diagramRef = useRef<HTMLDivElement | null>(null);
  const fileRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const chunkRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const currentQuestion = useChatStore((state) => state.currentQuestion);
  const streamedAnswer = useChatStore((state) => state.streamedAnswer);
  const sources = useChatStore((state) => state.sources);
  const isStreaming = useChatStore((state) => state.isStreaming);
  const streamError = useChatStore((state) => state.error);
  const resetChat = useChatStore((state) => state.reset);

  const fetchWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [sessionResponse, filesResponse, historyResponse] = await Promise.all([
        api.get<SessionSummary>(`/sessions/${sessionId}`),
        api.get<DocumentRecord[]>(`/api/sessions/${sessionId}/files`),
        api.get<ChatMessage[]>(`/sessions/${sessionId}/chat/history`),
      ]);

      const sessionDetail: SessionDetail = {
        ...sessionResponse.data,
        documents: filesResponse.data,
      };

      setSession(sessionDetail);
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

  const fileSignature = useMemo(() => {
    if (!session) {
      return "";
    }

    return session.documents.map((document) => `${document.id}:${document.status}:${document.chunk_count ?? 0}`).join("|");
  }, [session]);

  useEffect(() => {
    setSession(null);
    setHistory([]);
    setChunksByFile({});
    setChunkLoadingByFile({});
    setExpandedFiles({});
    setConnectorPaths([]);
    setError(null);
    setLoading(true);
    resetChat();
    void fetchWorkspace();
    return () => resetChat();
  }, [fetchWorkspace, resetChat, sessionId]);

  useEffect(() => {
    if (
      !session?.documents.some((document) =>
        ["uploaded", "chunking", "chunked", "processing", "queued"].includes(document.status)
      )
    ) {
      return;
    }

    const interval = window.setInterval(() => {
      void fetchWorkspace();
    }, 3000);

    return () => window.clearInterval(interval);
  }, [fetchWorkspace, session]);

  useEffect(() => {
    if (!session) {
      return;
    }

    const files = session.documents;
    if (!files.length) {
      setChunksByFile({});
      setChunkLoadingByFile({});
      return;
    }

    let isActive = true;

    const initialLoading = files.reduce<Record<string, boolean>>((acc, file) => {
      acc[file.id] = true;
      return acc;
    }, {});
    setChunkLoadingByFile(initialLoading);

    void Promise.all(
      files.map(async (file) => {
        try {
          const response = await api.get<ChunkRecord[]>(`/api/sessions/${sessionId}/files/${file.id}/chunks`);
          return { fileId: file.id, chunks: response.data };
        } catch {
          return { fileId: file.id, chunks: [] as ChunkRecord[] };
        }
      })
    ).then((results) => {
      if (!isActive) {
        return;
      }

      const nextChunksByFile = results.reduce<Record<string, ChunkRecord[]>>((acc, result) => {
        acc[result.fileId] = result.chunks;
        return acc;
      }, {});
      setChunksByFile(nextChunksByFile);

      const nextLoadingByFile = results.reduce<Record<string, boolean>>((acc, result) => {
        acc[result.fileId] = false;
        return acc;
      }, {});
      setChunkLoadingByFile(nextLoadingByFile);
    });

    return () => {
      isActive = false;
    };
  }, [fileSignature, session, sessionId]);

  useEffect(() => {
    const diagram = diagramRef.current;
    if (!diagram || !session) {
      setConnectorPaths([]);
      return;
    }

    const computePaths = () => {
      const root = diagramRef.current;
      if (!root || !session) {
        setConnectorPaths([]);
        return;
      }

      const rootRect = root.getBoundingClientRect();
      const nextPaths: ConnectorPath[] = [];

      session.documents.forEach((document) => {
        const sourceNode = fileRefs.current[document.id];
        if (!sourceNode) {
          return;
        }

        const sourceRect = sourceNode.getBoundingClientRect();
        const sourceX = sourceRect.right - rootRect.left;
        const sourceY = sourceRect.top + sourceRect.height / 2 - rootRect.top;

        const chunkRows = chunksByFile[document.id] ?? [];
        const isExpanded = Boolean(expandedFiles[document.id]);
        const isLoading = Boolean(chunkLoadingByFile[document.id]);
        const showSkeleton = ["uploaded", "chunking", "processing", "queued"].includes(document.status) || (isLoading && chunkRows.length === 0);

        const targetKeys = showSkeleton
          ? ["skeleton-0", "skeleton-1", "skeleton-2"].map((key) => `${document.id}:${key}`)
          : (isExpanded ? chunkRows : chunkRows.slice(0, 3)).map((chunk) => `${document.id}:chunk:${chunk.id}`);

        const visibleTargetKeys = targetKeys.filter((key) => chunkRefs.current[key]);

        visibleTargetKeys.forEach((key, index) => {
          const targetNode = chunkRefs.current[key];
          if (!targetNode) {
            return;
          }

          const targetRect = targetNode.getBoundingClientRect();
          const targetX = targetRect.left - rootRect.left;
          const targetY = targetRect.top + targetRect.height / 2 - rootRect.top;
          const dx = Math.max(80, targetX - sourceX);
          const spread = (index - (visibleTargetKeys.length - 1) / 2) * 16;

          const control1X = sourceX + dx * 0.4;
          const control2X = targetX - dx * 0.4;
          const control1Y = sourceY + spread;
          const control2Y = targetY - spread;

          nextPaths.push({
            id: `${document.id}-${key}`,
            d: `M ${sourceX} ${sourceY} C ${control1X} ${control1Y}, ${control2X} ${control2Y}, ${targetX} ${targetY}`,
            dimmed: showSkeleton,
          });
        });
      });

      setDiagramHeight(root.scrollHeight);
      setConnectorPaths(nextPaths);
    };

    const animationFrame = window.requestAnimationFrame(computePaths);
    const observer = new ResizeObserver(() => computePaths());
    observer.observe(diagram);
    window.addEventListener("resize", computePaths);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      observer.disconnect();
      window.removeEventListener("resize", computePaths);
    };
  }, [chunksByFile, chunkLoadingByFile, expandedFiles, fileSignature, session]);

  const latestTurn = buildLatestTurn(history);
  const displayedQuestion = currentQuestion || latestTurn.question;
  const displayedAnswer = streamedAnswer || latestTurn.answer;
  const canAsk = Boolean(session?.documents.some((document) => ["ready", "indexed"].includes(document.status)));

  const panelDocuments = session?.documents ?? [];

  function renderStatus(document: DocumentRecord) {
    if (document.status === "uploaded" || document.status === "processing" || document.status === "queued") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-white/50">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
          Processing...
        </span>
      );
    }

    if (document.status === "chunking") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-white/50">
          <Loader2 className="h-3 w-3 animate-spin text-primary" />
          Chunking...
        </span>
      );
    }

    if (document.status === "chunked") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-white/50">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
          Chunked
        </span>
      );
    }

    if (document.status === "indexed" || document.status === "ready") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-white/50">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          Ready
        </span>
      );
    }

    return null;
  }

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
                <div ref={diagramRef} className="relative space-y-5 pb-3 pr-2" style={{ minHeight: "280px" }}>
                  {panelDocuments.length === 0 ? (
                    <p className="px-2 pt-2 text-sm text-white/55">No documents uploaded yet.</p>
                  ) : null}

                  {panelDocuments.map((document) => {
                    const allChunks = chunksByFile[document.id] ?? [];
                    const isExpanded = Boolean(expandedFiles[document.id]);
                    const extraCount = Math.max(0, allChunks.length - 3);
                    const visibleChunks = allChunks.slice(0, 3);
                    const hiddenChunks = allChunks.slice(3);
                    const isChunkLoading = Boolean(chunkLoadingByFile[document.id]);
                    const showSkeleton =
                      ["uploaded", "chunking", "processing", "queued"].includes(document.status) ||
                      (isChunkLoading && allChunks.length === 0);

                    return (
                      <div key={document.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-4">
                        <div
                          ref={(element) => {
                            fileRefs.current[document.id] = element;
                          }}
                          className="glass flex min-h-12 items-center justify-between gap-2 rounded-full px-3"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FileText className="h-4 w-4 shrink-0 text-primary" />
                            <span className="truncate text-sm text-white">{document.file_name}</span>
                          </div>
                          {renderStatus(document)}
                        </div>

                        <div className="space-y-2">
                          {showSkeleton ? (
                            Array.from({ length: 3 }).map((_, index) => (
                              <div
                                key={`${document.id}-skeleton-${index}`}
                                ref={(element) => {
                                  chunkRefs.current[`${document.id}:skeleton-${index}`] = element;
                                }}
                              >
                                <Skeleton className="h-[52px] w-full rounded-lg bg-white/10" />
                              </div>
                            ))
                          ) : (
                            <>
                              {visibleChunks.map((chunk) => (
                                <div
                                  key={chunk.id}
                                  ref={(element) => {
                                    chunkRefs.current[`${document.id}:chunk:${chunk.id}`] = element;
                                  }}
                                  className="rounded-lg border border-primary/20 bg-[rgba(255,255,255,0.07)] p-2"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[10px] text-white/55">
                                    <span>#{chunk.chunk_index}</span>
                                    <span>{chunk.token_count} tokens</span>
                                  </div>
                                  <p className="mt-1 line-clamp-1 text-xs text-white/75">
                                    {chunk.content.slice(0, 60)}
                                    {chunk.content.length > 60 ? "…" : ""}
                                  </p>
                                </div>
                              ))}

                              <AnimatePresence initial={false}>
                                {isExpanded
                                  ? hiddenChunks.map((chunk) => (
                                    <motion.div
                                      key={chunk.id}
                                      initial={{ opacity: 0, y: -4, height: 0 }}
                                      animate={{ opacity: 1, y: 0, height: "auto" }}
                                      exit={{ opacity: 0, y: -4, height: 0 }}
                                      transition={{ duration: 0.18, ease: "easeOut" }}
                                      ref={(element) => {
                                        chunkRefs.current[`${document.id}:chunk:${chunk.id}`] = element;
                                      }}
                                      className="rounded-lg border border-primary/20 bg-[rgba(255,255,255,0.07)] p-2"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-[10px] text-white/55">
                                        <span>#{chunk.chunk_index}</span>
                                        <span>{chunk.token_count} tokens</span>
                                      </div>
                                      <p className="mt-1 line-clamp-1 text-xs text-white/75">
                                        {chunk.content.slice(0, 60)}
                                        {chunk.content.length > 60 ? "…" : ""}
                                      </p>
                                    </motion.div>
                                  ))
                                  : null}
                              </AnimatePresence>

                              {extraCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedFiles((current) => ({
                                      ...current,
                                      [document.id]: !current[document.id],
                                    }))
                                  }
                                  className="glass inline-flex h-8 items-center rounded-full px-3 text-xs text-white/70"
                                >
                                  {isExpanded ? "Show less" : `+${extraCount} more chunks`}
                                </button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {panelDocuments.length > 0 && diagramHeight > 0 ? (
                    <svg
                      className="pointer-events-none absolute inset-0 h-full w-full"
                      viewBox={`0 0 1000 ${diagramHeight}`}
                      fill="none"
                      preserveAspectRatio="none"
                    >
                      <defs>
                        <marker id="chunk-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                          <path d="M0,0 L8,4 L0,8 z" fill="rgba(124,92,252,0.82)" />
                        </marker>
                      </defs>
                      {connectorPaths.map((path) => (
                        <path
                          key={path.id}
                          d={path.d}
                          className="connector-dashed"
                          stroke={path.dimmed ? "rgba(124,92,252,0.30)" : "rgba(124,92,252,0.72)"}
                          strokeWidth="1.9"
                          markerEnd="url(#chunk-arrow)"
                        />
                      ))}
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
