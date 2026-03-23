import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type AppFrameProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  className?: string;
};

export function AppFrame({ eyebrow, title, subtitle, children, action, footer, className }: AppFrameProps) {
  return (
    <main className="frame-grid min-h-screen p-4 md:p-6">
      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-7xl overflow-hidden rounded-[2rem] border border-border/70 bg-card/70 shadow-[0_20px_80px_rgba(87,68,32,0.18)] md:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="flex flex-col justify-between border-b border-border/70 bg-card/90 p-6 md:border-b-0 md:border-r">
          <div className="space-y-6">
            <div>
              <p className="font-display text-3xl tracking-[0.22em] text-primary">FINDAI</p>
              <p className="mt-3 text-xs uppercase tracking-[0.3em] text-muted-foreground">{eyebrow}</p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-background/60 p-4 text-sm text-muted-foreground">
              Local sessions, document ingestion, and streamed answers in one workspace.
            </div>
          </div>
          <div className="rounded-2xl border border-border/70 bg-background/50 p-4 text-sm text-muted-foreground">
            {footer ?? "User Account"}
          </div>
        </aside>
        <section className={cn("flex min-h-[calc(100vh-2rem)] flex-col", className)}>
          <header className="flex flex-col gap-4 border-b border-border/70 px-6 py-5 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-muted-foreground">{eyebrow}</p>
              <h1 className="font-display text-3xl tracking-[0.06em] text-primary">{title}</h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>
            </div>
            {action}
          </header>
          <div className="flex-1 p-6">{children}</div>
        </section>
      </div>
    </main>
  );
}
