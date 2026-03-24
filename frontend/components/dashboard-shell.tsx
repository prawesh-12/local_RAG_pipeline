"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { CloudUpload, Files, Loader2, MessageSquareMore, Plus, Sparkles } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { extractErrorMessage } from "@/lib/errors";
import type { SessionSummary } from "@/lib/types";

function getProgressValue(session: SessionSummary) {
  const { total, ready, processing } = session.document_counts;
  if (total <= 0) {
    return 0;
  }

  const readyWeight = ready;
  const processingWeight = processing * 0.55;
  return Math.max(2, Math.min(100, Math.round(((readyWeight + processingWeight) / total) * 100)));
}

function getProgressLabel(session: SessionSummary) {
  if (session.document_counts.failed > 0) {
    return "Failed";
  }
  if (session.document_counts.processing > 0) {
    return "Processing";
  }
  if (session.document_counts.ready > 0) {
    return "Ready";
  }
  return "Empty";
}

export function DashboardShell() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [sectionType, setSectionType] = useState("");
  const [creating, setCreating] = useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [selectedSession, setSelectedSession] = useState<SessionSummary | null>(null);

  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => Number(new Date(b.created_at)) - Number(new Date(a.created_at))),
    [sessions]
  );

  async function fetchSessions(silent = false) {
    if (!silent) {
      setLoading(true);
    }
    try {
      const response = await api.get<SessionSummary[]>("/sessions");
      setSessions(response.data);
      setError(null);
    } catch (loadError) {
      setError(extractErrorMessage(loadError, "Failed to load sessions."));
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }

  async function createSession() {
    if (!title.trim() || !sectionType.trim()) {
      return;
    }

    setCreating(true);
    try {
      const response = await api.post<SessionSummary>("/sessions", {
        title: title.trim(),
        section_type: sectionType.trim(),
      });
      setSessions((current) => [response.data, ...current]);
      setCreateDialogOpen(false);
      setTitle("");
      setSectionType("");
      setError(null);
    } catch (createError) {
      setError(extractErrorMessage(createError, "Failed to create session."));
    } finally {
      setCreating(false);
    }
  }

  async function uploadToSession() {
    if (!selectedSession || !uploadFile) {
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const payload = new FormData();
      payload.append("file", uploadFile);
      payload.append("session_id", selectedSession.id);

      await api.post(`/sessions/${selectedSession.id}/documents/upload`, payload, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });

      setUploadDialogOpen(false);
      setUploadFile(null);
      await fetchSessions(true);
    } catch (uploadErr) {
      setUploadError(extractErrorMessage(uploadErr, "Failed to upload file."));
    } finally {
      setUploading(false);
    }
  }

  function openUploadDialog(session: SessionSummary) {
    setSelectedSession(session);
    setUploadError(null);
    setUploadFile(null);
    setUploadDialogOpen(true);
  }

  useEffect(() => {
    void fetchSessions();
  }, []);

  useEffect(() => {
    if (!sortedSessions.some((session) => session.document_counts.processing > 0)) {
      return;
    }

    const interval = window.setInterval(() => {
      void fetchSessions(true);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [sortedSessions]);

  return (
    <motion.main
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="flex h-screen w-full"
    >
      <aside className="glass hidden h-screen w-[220px] flex-col justify-between border-r border-white/10 p-5 md:flex">
        <div className="space-y-5">
          <div className="flex items-center gap-2">
            <span className="text-lg">⚡</span>
            <p className="text-2xl font-bold tracking-tight text-white">FindAI</p>
          </div>
          <Separator className="bg-white/10" />
          <div className="h-[58vh]" />
        </div>
        <div className="glass rounded-xl p-3">
          <div className="flex items-center gap-3">
            <Avatar className="h-9 w-9 ring-1 ring-primary/45">
              <AvatarFallback className="bg-gradient-to-br from-primary to-secondary text-white">FA</AvatarFallback>
            </Avatar>
            <p className="text-sm font-medium text-white">FindAI User</p>
          </div>
        </div>
      </aside>

      <section className="relative min-w-0 flex-1 px-4 py-4 md:px-6 md:py-5">
        <ScrollArea className="h-[calc(100vh-2rem)] md:h-[calc(100vh-2.5rem)]">
          <div className="mx-auto w-full max-w-7xl space-y-6 pb-8">
            <div className="flex items-center justify-between gap-4">
              <p className="text-xs uppercase tracking-[0.32em] text-muted-foreground">All Sessions</p>
              <Button
                className="btn-gradient h-11 rounded-full px-5"
                onClick={() => setCreateDialogOpen(true)}
              >
                <Plus className="h-4 w-4" />
                New Session
              </Button>
            </div>

            {error ? <p className="text-sm text-red-300">{error}</p> : null}

            <div className="relative">
              <Card className="glass overflow-hidden border-white/10 bg-transparent">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-white/10 hover:bg-transparent">
                      <TableHead className="text-[11px] uppercase tracking-[0.24em] text-white/45">S.No</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-[0.24em] text-white/45">Title</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-[0.24em] text-white/45">Section Type</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-[0.24em] text-white/45">Upload Files</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-[0.24em] text-white/45">Progress</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-[0.24em] text-white/45">Ask Questions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow className="h-14 border-white/10 hover:bg-white/[0.02]">
                      <TableCell className="text-white/85">1</TableCell>
                      <TableCell className="font-medium text-white">Packaging Contractor Analysis</TableCell>
                      <TableCell>
                        <Badge className="rounded-md border border-primary/60 bg-transparent text-primary">WareHouse 2</Badge>
                      </TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" className="text-white/90 hover:ring-1 hover:ring-primary/60">
                          <CloudUpload className="h-4 w-4" />
                        </Button>
                      </TableCell>
                      <TableCell>
                        <div className="flex w-[120px] items-center">
                          <Progress
                            value={0}
                            className="w-[120px] bg-[rgba(255,255,255,0.08)]"
                            indicatorClassName="bg-primary"
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" className="text-white/90 hover:ring-1 hover:ring-primary/60">
                          <MessageSquareMore className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>

                    {loading ? (
                      <TableRow className="h-14 border-white/10 hover:bg-transparent">
                        <TableCell colSpan={6}>
                          <span className="inline-flex items-center gap-2 text-sm text-white/60">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Loading sessions...
                          </span>
                        </TableCell>
                      </TableRow>
                    ) : null}

                    {sortedSessions.map((session, index) => (
                      <TableRow key={session.id} className="h-14 border-white/10 hover:bg-white/[0.02]">
                        <TableCell className="text-white/80">{index + 2}</TableCell>
                        <TableCell className="font-medium text-white">{session.title}</TableCell>
                        <TableCell>
                          <Badge className="rounded-md border border-primary/55 bg-transparent text-primary">
                            {session.section_type}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-white/90 hover:ring-1 hover:ring-primary/60"
                            onClick={() => openUploadDialog(session)}
                            aria-label={`Upload files for ${session.title}`}
                          >
                            <CloudUpload className="h-4 w-4" />
                          </Button>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1.5">
                            <div className="flex w-[120px] items-center">
                              <Progress
                                value={getProgressValue(session)}
                                className="w-[120px] bg-[rgba(255,255,255,0.08)]"
                                indicatorClassName="bg-primary"
                              />
                            </div>
                            <p className="text-[10px] uppercase tracking-[0.2em] text-white/45">{getProgressLabel(session)}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Button
                            asChild
                            size="icon"
                            variant="ghost"
                            disabled={!session.can_chat}
                            className="text-white/90 hover:ring-1 hover:ring-primary/60"
                          >
                            {session.can_chat ? (
                              <Link href={`/sessions/${session.id}`} aria-label={`Ask questions in ${session.title}`}>
                                <MessageSquareMore className="h-4 w-4" />
                              </Link>
                            ) : (
                              <span aria-hidden="true">
                                <MessageSquareMore className="h-4 w-4" />
                              </span>
                            )}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}

                    {!loading && sortedSessions.length === 0 ? (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                          No more sessions. Click + New Session to add.
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </Card>

              <div className="glass pointer-events-none absolute left-0 top-1/2 hidden w-40 -translate-x-[11rem] -translate-y-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm text-white/90 lg:flex">
                <Files className="h-4 w-4 text-primary" />
                Multi-file RAG
              </div>
              <div className="glass pointer-events-none absolute right-0 top-1/2 hidden w-40 translate-x-[11rem] -translate-y-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm text-white/90 lg:flex">
                <Sparkles className="h-4 w-4 text-secondary" />
                Ask AI Instantly
              </div>

              <svg className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block" viewBox="0 0 1200 520" fill="none" preserveAspectRatio="none">
                <path d="M-8 260 C 140 248, 360 248, 600 260" className="connector-dashed" stroke="rgba(124,92,252,0.65)" strokeWidth="2" />
                <path d="M1208 260 C 1060 248, 840 248, 600 260" className="connector-dashed" stroke="rgba(79,142,247,0.65)" strokeWidth="2" />
              </svg>
            </div>
          </div>
        </ScrollArea>
      </section>

      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="glass border-white/15 bg-[#0e1020]/90 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Session</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Packaging Contractor Analysis"
              className="h-11 border-white/15 bg-white/5 text-white placeholder:text-white/45"
            />
            <Input
              value={sectionType}
              onChange={(event) => setSectionType(event.target.value)}
              placeholder="WareHouse 2"
              className="h-11 border-white/15 bg-white/5 text-white placeholder:text-white/45"
            />
            <Button
              className="btn-gradient h-11 w-full rounded-full"
              disabled={creating || !title.trim() || !sectionType.trim()}
              onClick={createSession}
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Create
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="glass border-white/15 bg-[#0e1020]/95 text-white sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-center text-2xl font-semibold">Upload Files</DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <div className="flex justify-center">
              <CloudUpload className="flow-pulse h-12 w-12 text-primary" />
            </div>

            <p className="text-center text-sm text-white/65">Drag &amp; drop your files here, or click to browse</p>

            <label className="block cursor-pointer rounded-2xl border border-dashed border-primary/65 bg-white/[0.03] p-8 text-center transition hover:bg-white/[0.05]">
              <input
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setUploadFile(file);
                }}
              />
              <p className="text-sm text-white/70">{uploadFile ? uploadFile.name : "Click to choose file"}</p>
            </label>

            <p className="text-center text-xs text-white/45">Supports PDF, DOCX, TXT</p>

            {selectedSession ? (
              <p className="text-center text-xs uppercase tracking-[0.2em] text-white/55">Session: {selectedSession.title}</p>
            ) : null}

            {uploadError ? <p className="text-sm text-red-300">{uploadError}</p> : null}

            <Button
              className="btn-gradient h-11 w-full rounded-full"
              disabled={!uploadFile || uploading || !selectedSession}
              onClick={uploadToSession}
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Upload
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </motion.main>
  );
}
