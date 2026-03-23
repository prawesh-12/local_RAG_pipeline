"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";

import { api } from "@/lib/api";
import { extractErrorMessage } from "@/lib/errors";
import type { SessionSummary } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type NewSessionDialogProps = {
  onCreated: (session: SessionSummary) => void;
};

export function NewSessionDialog({ onCreated }: NewSessionDialogProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [sectionType, setSectionType] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleCreate() {
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await api.post<SessionSummary>("/sessions", {
        title,
        section_type: sectionType,
      });

      onCreated(response.data);
      setOpen(false);
      setTitle("");
      setSectionType("");
    } catch (createError) {
      setError(extractErrorMessage(createError, "Failed to create the session."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" />
          New Session
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create a new session</DialogTitle>
          <DialogDescription>Capture the dashboard row first, then upload PDFs into that session.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="session-title">Title</Label>
            <Input id="session-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Packaging contractor analysis" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="section-type">Section type</Label>
            <Input id="section-type" value={sectionType} onChange={(event) => setSectionType(event.target.value)} placeholder="Warehouse 2" />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isSubmitting || !title.trim() || !sectionType.trim()}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Create session
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
