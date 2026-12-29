import { z } from "zod";

export function daysInMonth(year: string, month: string): number {
  return new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
}

export const ledgerFiltersSchema = z.object({
  q: z.string().max(100).default(""),
  year: z.string().regex(/^$|^[1-9]\d{3}$/).default(""),
  month: z.string().regex(/^$|^(?:[1-9]|1[0-2])$/).default(""),
  day: z.string().regex(/^$|^(?:[1-9]|[12]\d|3[01])$/).default(""),
  direction: z.enum(["", "employee_request", "lawyer_reply"]).default(""),
  status: z.enum(["", "pending", "sending", "sent", "skipped"]).default(""),
}).refine((v) => !v.month || !!v.year, "选择月份前请先填写年份")
  .refine((v) => !v.day || (!!v.year && !!v.month && Number(v.day) <= daysInMonth(v.year, v.month)), "请选择有效的日期");

export type LedgerFilters = z.infer<typeof ledgerFiltersSchema>;

/** Half-open interval, matching the desk's Asia/Shanghai display timezone. */
export function ledgerDateRange(filters: Pick<LedgerFilters, "year" | "month" | "day">) {
  if (!filters.year) return null;
  const year = Number(filters.year);
  const month = filters.month ? Number(filters.month) - 1 : 0;
  const day = filters.day ? Number(filters.day) : 1;
  const start = Date.UTC(year, month, day) - 8 * 60 * 60 * 1000;
  const end = filters.day ? Date.UTC(year, month, day + 1)
    : filters.month ? Date.UTC(year, month + 1, 1) : Date.UTC(year + 1, 0, 1);
  return { start: new Date(start).toISOString(), end: new Date(end - 8 * 60 * 60 * 1000).toISOString() };
}

export function cleanLedgerQuery(q: string): string {
  return q.replace(/[,()%*\\"']/g, " ").trim().slice(0, 60);
}

// Shared by the paged list and full export so both apply exactly the same filters.
export function applyLedgerFilters<T extends {
  gte: (column: string, value: string) => T;
  lt: (column: string, value: string) => T;
  eq: (column: string, value: string) => T;
  or: (expression: string) => T;
}>(query: T, filters: LedgerFilters): T {
  const range = ledgerDateRange(filters);
  if (range) query = query.gte("received_at", range.start).lt("received_at", range.end);
  if (filters.direction) query = query.eq("kind", filters.direction);
  if (filters.status) query = query.eq("forward_status", filters.status);
  const q = cleanLedgerQuery(filters.q);
  if (q) query = query.or(`subject.ilike.%${q}%,from_name.ilike.%${q}%,from_email.ilike.%${q}%,ai_summary.ilike.%${q}%,forward_subject.ilike.%${q}%`);
  return query;
}