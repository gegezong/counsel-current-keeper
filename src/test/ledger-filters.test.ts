import { describe, expect, it } from "vitest";
import { applyLedgerFilters, ledgerDateRange, ledgerFiltersSchema } from "@/lib/ledger-filters";

describe("台账日期筛选（北京时间）", () => {
  it("全年包含年初午夜，排除下一年午夜", () => {
    expect(ledgerDateRange({ year: "2026", month: "", day: "" })).toEqual({ start: "2025-12-31T16:00:00.000Z", end: "2026-12-31T16:00:00.000Z" });
  });
  it("月份正确跨到下一年", () => {
    expect(ledgerDateRange({ year: "2026", month: "12", day: "" })).toEqual({ start: "2026-11-30T16:00:00.000Z", end: "2026-12-31T16:00:00.000Z" });
  });
  it("具体日期只包含当天的24小时", () => {
    expect(ledgerDateRange({ year: "2026", month: "12", day: "25" })).toEqual({ start: "2026-12-24T16:00:00.000Z", end: "2026-12-25T16:00:00.000Z" });
  });
  it("拒绝无效日期并接受闰日", () => {
    expect(ledgerFiltersSchema.safeParse({ year: "2026", month: "2", day: "29" }).success).toBe(false);
    expect(ledgerFiltersSchema.safeParse({ year: "2028", month: "2", day: "29" }).success).toBe(true);
    expect(ledgerFiltersSchema.safeParse({ month: "12" }).success).toBe(false);
  });
  it("不选时间时不限制日期", () => {
    expect(ledgerDateRange({ year: "", month: "", day: "" })).toBeNull();
  });
  it("日期、方向、状态和搜索共同应用于列表及导出", () => {
    const calls: unknown[] = [];
    const query = {
      gte: (column: string, value: string) => { calls.push(["gte", column, value]); return query; },
      lt: (column: string, value: string) => { calls.push(["lt", column, value]); return query; },
      eq: (column: string, value: string) => { calls.push(["eq", column, value]); return query; },
      or: (value: string) => { calls.push(["or", value]); return query; },
    };
    applyLedgerFilters(query, ledgerFiltersSchema.parse({ year: "2026", direction: "lawyer_reply", status: "sent", q: "legal@highfashion.com.hk" }));
    expect(calls).toEqual([
      ["gte", "received_at", "2025-12-31T16:00:00.000Z"],
      ["lt", "received_at", "2026-12-31T16:00:00.000Z"],
      ["eq", "kind", "lawyer_reply"],
      ["eq", "forward_status", "sent"],
      ["or", "subject.ilike.%legal@highfashion.com.hk%,from_name.ilike.%legal@highfashion.com.hk%,from_email.ilike.%legal@highfashion.com.hk%,ai_summary.ilike.%legal@highfashion.com.hk%,forward_subject.ilike.%legal@highfashion.com.hk%"],
    ]);
  });
});