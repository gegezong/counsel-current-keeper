import type { ReactNode } from "react";
import { Paperclip } from "lucide-react";

export function PageHeader({ title, desc, actions }: { title: string; desc?: string | undefined; actions?: ReactNode }) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 border-b bg-card px-6 py-6 lg:px-10">
      <div className="min-w-0">
        <h1 className="truncate font-serif text-2xl font-semibold">{title}</h1>
        {desc && <p className="mt-1 text-sm text-muted-foreground">{desc}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </header>
  );
}

export function DirectionBadge({ kind }: { kind: string }) {
  const lawyer = kind === "lawyer_reply";
  return (
    <span
      className={`inline-flex shrink-0 whitespace-nowrap items-center rounded px-2 py-0.5 text-xs font-medium ${
        lawyer ? "bg-seal-soft text-seal" : "bg-accent text-primary"
      }`}
    >
      {lawyer ? "律师 → 员工" : "员工 → 律师"}
    </span>
  );
}

const statusStyle: Record<string, string> = {
  待发律师: "bg-warning-soft text-warning",
  待转发员工: "bg-warning-soft text-warning",
  等待律师回复: "bg-accent text-primary",
  已回复员工: "bg-success-soft text-success",
  已办结: "bg-muted text-muted-foreground",
  已忽略: "bg-muted text-muted-foreground",
  待确认: "bg-warning-soft text-warning",
  已转发: "bg-success-soft text-success",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex shrink-0 whitespace-nowrap items-center rounded px-2 py-0.5 text-xs font-medium ${statusStyle[status] ?? "bg-muted text-muted-foreground"}`}>
      {status}
    </span>
  );
}

export function forwardLabel(status: string): string {
  return status === "sent" ? "已转发" : status === "skipped" ? "已忽略" : "待确认";
}

export function Files({ files }: { files: Array<{ name: string; size: number }> }) {
  if (files.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {files.map((f, i) => (
        <span key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded border bg-background px-2 py-0.5 text-xs text-muted-foreground">
          <Paperclip className="size-3 shrink-0" />
          <span className="truncate">{f.name}</span>
        </span>
      ))}
    </div>
  );
}

export function formatTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric" }).format(new Date(iso));
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
