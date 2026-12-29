import { useState } from "react";
import { CalendarDays, ListFilter, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { daysInMonth, ledgerFiltersSchema, type LedgerFilters as Filters } from "@/lib/ledger-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function FilterSelect({ label, value, onChange, options, disabled = false }: {
  label: string; value: string; onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>; disabled?: boolean;
}) {
  return <div className="space-y-2">
    <Label>{label}</Label>
    <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)} disabled={disabled}>
      <SelectTrigger aria-label={label} className="bg-background"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">全部{label}</SelectItem>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

export function LedgerFilters({ initial, onApply, onReset }: { initial: Filters; onApply: (filters: Filters) => void; onReset: () => void }) {
  const [form, setForm] = useState(initial);
  const validYear = /^[1-9]\d{3}$/.test(form.year);
  const days = validYear && form.month ? daysInMonth(form.year, form.month) : 31;
  return (
    <form className="rounded-xl border bg-card shadow-paper" onSubmit={(e) => {
      e.preventDefault();
      const result = ledgerFiltersSchema.safeParse({ ...form, q: form.q.trim() });
      if (!result.success) { toast.error(result.error.issues[0]?.message ?? "请检查筛选条件"); return; }
      onApply(result.data);
    }}>
      <div className="grid gap-4 border-b px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(280px,400px)] md:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold"><ListFilter className="size-4 text-primary" />筛选记录</h2>
          <p className="mt-1 text-xs text-muted-foreground">按邮件接收时间筛选 · 北京时间，支持组合查询</p>
        </div>
        <div className="relative min-w-0">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={form.q} maxLength={100} onChange={(e) => setForm({ ...form, q: e.target.value })} placeholder="搜索主题、人员、邮箱或内容" className="bg-background pl-9" aria-label="搜索台账" />
        </div>
      </div>
      <div className="grid gap-4 px-5 py-4 sm:grid-cols-3 xl:grid-cols-[1fr_1fr_1fr_1.3fr_1fr]">
        <div className="space-y-2">
          <Label htmlFor="ledger-year" className="flex gap-1.5"><CalendarDays className="size-3.5" />年份</Label>
          <Input id="ledger-year" type="number" min={1000} max={9999} placeholder="全部年份" value={form.year} className="bg-background" onChange={(e) => setForm({ ...form, year: e.target.value, month: "", day: "" })} />
        </div>
        <FilterSelect label="月份" value={form.month} disabled={!validYear} onChange={(month) => setForm({ ...form, month, day: "" })} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}月` }))} />
        <FilterSelect label="日期" value={form.day} disabled={!validYear || !form.month} onChange={(day) => setForm({ ...form, day })} options={Array.from({ length: days }, (_, i) => ({ value: String(i + 1), label: `${i + 1}日` }))} />
        <FilterSelect label="方向" value={form.direction} onChange={(direction) => setForm({ ...form, direction: direction as Filters["direction"] })} options={[{ value: "employee_request", label: "员工 → 律师" }, { value: "lawyer_reply", label: "律师 → 员工" }]} />
        <FilterSelect label="状态" value={form.status} onChange={(status) => setForm({ ...form, status: status as Filters["status"] })} options={[{ value: "pending", label: "待确认" }, { value: "sending", label: "发送中" }, { value: "sent", label: "已转发" }, { value: "skipped", label: "已忽略" }]} />
      </div>
      <div className="flex items-center justify-between gap-3 px-5 pb-4">
        <p className="text-xs text-muted-foreground">先选年份，再细化到月份和日期</p>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="ghost" onClick={onReset} className="gap-1.5"><RotateCcw className="size-3.5" />重置</Button>
          <Button type="submit" className="gap-1.5"><Search className="size-3.5" />查询</Button>
        </div>
      </div>
    </form>
  );
}