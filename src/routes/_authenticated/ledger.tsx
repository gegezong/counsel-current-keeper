import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Download, Pencil, Mail, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { exportLedger, getLedger, updateCaseInfo } from "@/lib/desk.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DirectionBadge, PageHeader, StatusBadge, forwardLabel, formatDay, formatTime } from "@/components/desk";
import { LedgerFilters } from "@/components/LedgerFilters";
import { ledgerFiltersSchema, type LedgerFilters as Filters } from "@/lib/ledger-filters";

export const Route = createFileRoute("/_authenticated/ledger")({
  validateSearch: (s: Record<string, unknown>): { q?: string; page?: number; year?: string; month?: string; day?: string; direction?: Filters["direction"]; status?: Filters["status"] } => {
    const q = s["q"];
    const page = Number(s["page"]);
    const parsed = ledgerFiltersSchema.safeParse({
      year: String(s["year"] ?? ""), month: String(s["month"] ?? ""), day: String(s["day"] ?? ""),
      direction: s["direction"] ?? "", status: s["status"] ?? "",
    });
    const filters = parsed.success ? parsed.data : ledgerFiltersSchema.parse({});
    return {
      ...(typeof q === "string" && q ? { q } : {}),
      ...(Number.isInteger(page) && page > 1 ? { page } : {}),
      ...(filters.year ? { year: filters.year } : {}),
      ...(filters.month ? { month: filters.month } : {}),
      ...(filters.day ? { day: filters.day } : {}),
      ...(filters.direction ? { direction: filters.direction } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    };
  },
  head: () => ({ meta: [{ title: "沟通台账 · 法务对接台" }, { name: "description", content: "按日期、方向和状态查询法务沟通记录、查看沟通邮箱并导出台账。" }, { property: "og:title", content: "沟通台账 · 法务对接台" }, { property: "og:description", content: "统一管理法务沟通记录与咨询台账。" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: LedgerPage,
});

interface CaseInfo {
  id: string;
  case_no: string;
  branch: string;
  department: string;
  consult_lawyer: string;
  remark: string;
}

function EditCaseDialog({ info, onClose }: { info: CaseInfo; onClose: () => void }) {
  const qc = useQueryClient();
  const save = useServerFn(updateCaseInfo);
  const [form, setForm] = useState({ branch: info.branch, department: info.department, consult_lawyer: info.consult_lawyer, remark: info.remark });
  const mutation = useMutation({
    mutationFn: () => save({ data: { id: info.id, ...form } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ledger"] });
      void qc.invalidateQueries({ queryKey: ["case", info.id] });
      toast.success("已保存");
      onClose();
    },
    onError: () => toast.error("保存失败，请重试"),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>编辑台账信息</DialogTitle>
          <DialogDescription>事项 {info.case_no}。分公司和部门填过一次后，同一位咨询人下次来信会自动带出。</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="case-branch">分公司</Label>
              <Input id="case-branch" maxLength={50} value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="case-department">部门</Label>
              <Input id="case-department" maxLength={50} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="case-lawyer">咨询律师</Label>
            <Input id="case-lawyer" maxLength={50} value={form.consult_lawyer} onChange={(e) => setForm({ ...form, consult_lawyer: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="case-remark">备注</Label>
            <Textarea id="case-remark" maxLength={500} rows={3} value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} placeholder="例如：1月16日已回复" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LedgerPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? "";
  const page = search.page ?? 1;
  const filters = ledgerFiltersSchema.parse({ ...search, q: q.slice(0, 100) });
  const filtered = !!(q || filters.year || filters.direction || filters.status);
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState<CaseInfo | null>(null);
  const fetchLedger = useServerFn(getLedger);
  const fetchAll = useServerFn(exportLedger);
  const ledger = useQuery({
    queryKey: ["ledger", filters, page],
    queryFn: () => fetchLedger({ data: { ...filters, page } }),
  });
  const total = ledger.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (ledger.data?.pageSize ?? 30)));

  async function download() {
    setExporting(true);
    try {
      const rows = await fetchAll({ data: filters });
      const { default: writeExcelFile } = await import("write-excel-file/browser");
      const header = ["序号", "事项编号", "分公司", "部门", "咨询人", "咨询人邮箱", "咨询日期", "咨询方式", "咨询律师", "备注", "方向", "时间", "发件人", "收件人", "内容摘要", "文件", "类别", "状态", "转发时间"];
      const sheet = [
        header.map((value) => ({ value, fontWeight: "bold" as const })),
        ...rows.map((r, i) =>
          [
            i + 1,
            r.case_no,
            r.branch,
            r.department,
            r.requester,
            r.requester_email,
            r.consult_date ? formatDay(r.consult_date) : "",
            `邮件：${r.subject}`,
            r.consult_lawyer,
            r.remark,
            r.direction,
            formatTime(r.received_at),
            r.from,
            r.to,
            r.summary,
            r.files,
            r.category,
            r.status,
            r.forwarded_at ? formatTime(r.forwarded_at) : "",
          ].map(
            (value) => ({ value }),
          ),
        ),
      ];
      const blob = await writeExcelFile(sheet, {
        columns: [6, 14, 10, 14, 12, 30, 10, 36, 10, 24, 12, 18, 28, 24, 48, 30, 12, 10, 18].map((width) => ({ width })),
      }).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `法务沟通台账-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      toast.error("导出失败，请重试");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="沟通台账"
        desc="往来邮件自动登记，沟通进展一目了然"
        actions={
          <Button variant="outline" onClick={() => void download()} disabled={exporting} className="gap-2">
            <Download className="size-4" />
            {exporting ? "导出中…" : filtered ? "导出筛选结果" : "导出 Excel"}
          </Button>
        }
      />
      <div className="space-y-4 px-6 py-8 lg:px-10">
        <LedgerFilters key={JSON.stringify(search)} initial={filters} onApply={(next) => {
          void navigate({ to: ".", search: { ...next, page: 1 } });
        }} onReset={() => void navigate({ to: ".", search: {} })} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">{filtered ? "筛选结果" : "全部记录"}<span className="ml-2 rounded-full bg-secondary px-2.5 py-0.5 text-xs tabular-nums text-secondary-foreground">{total} 条</span></p>
          <p className="text-xs text-muted-foreground">左右滑动查看完整台账 · 右侧可随时编辑</p>
        </div>
        {ledger.isError && <p className="text-sm text-destructive">加载失败，请刷新页面重试。</p>}
        <div className="ledger-table overflow-hidden rounded-xl border bg-card shadow-paper">
          <Table aria-label="沟通台账记录">
            <TableHeader className="bg-secondary/70 [&_th]:h-12 [&_th]:whitespace-nowrap [&_th]:px-4 [&_th]:font-medium [&_th]:text-foreground">
              <TableRow>
                <TableHead className="whitespace-nowrap">时间</TableHead>
                <TableHead className="whitespace-nowrap">事项编号</TableHead>
                <TableHead className="min-w-32">方向</TableHead>
                <TableHead className="whitespace-nowrap">分公司</TableHead>
                <TableHead className="whitespace-nowrap">部门</TableHead>
                <TableHead className="min-w-56">咨询人</TableHead>
                <TableHead className="min-w-72">沟通邮箱</TableHead>
                <TableHead className="whitespace-nowrap">咨询日期</TableHead>
                <TableHead className="min-w-80">咨询方式</TableHead>
                <TableHead className="whitespace-nowrap">咨询律师</TableHead>
                <TableHead className="min-w-40">备注</TableHead>
                <TableHead className="min-w-40">文件</TableHead>
                <TableHead className="min-w-24">状态</TableHead>
                <TableHead className="ledger-operation sticky right-0 z-20 min-w-24 bg-secondary text-center">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="[&_td]:px-4 [&_td]:py-4 [&_td]:align-top">
              {ledger.data?.rows.map((m) => (
                <TableRow key={m.id} className="group even:bg-muted/25">
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatTime(m.received_at)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {m.cases ? (
                      <Link to="/cases/$caseId" params={{ caseId: m.cases.id }} className="font-mono text-xs text-primary underline">
                        {m.cases.case_no}
                      </Link>
                    ) : (
                      <span className="text-xs text-muted-foreground">未归属</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <DirectionBadge kind={m.kind} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{m.cases?.branch || "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{m.cases?.department || "—"}</TableCell>
                  <TableCell>
                    <p className="whitespace-nowrap text-sm font-medium">{m.cases?.requester_name ?? (m.kind === "lawyer_reply" ? "—" : m.from_name)}</p>
                    <p className="mt-1 whitespace-nowrap text-xs text-muted-foreground">{m.cases?.requester_email || (m.kind === "employee_request" ? m.from_email : "—")}</p>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex items-start gap-1.5"><Mail className="mt-0.5 size-3 shrink-0 text-muted-foreground" /><span className="whitespace-nowrap"><span className="text-muted-foreground">发件：</span>{m.from_email || "—"}</span></div>
                    <div className="mt-2 flex items-start gap-1.5"><ArrowRight className="mt-0.5 size-3 shrink-0 text-muted-foreground" /><span><span className="text-muted-foreground">转发至：</span>{m.forward_to.length ? m.forward_to.map((email) => <span key={email} className="block whitespace-nowrap">{email}</span>) : "待指定"}</span></div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{formatDay(m.cases?.created_at)}</TableCell>
                  <TableCell>
                    <p className="text-sm font-medium">邮件：{m.cases?.subject ?? m.subject}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground" title={m.ai_summary}>{m.ai_summary}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{m.cases?.consult_lawyer || "—"}</TableCell>
                  <TableCell className="text-sm">{m.cases?.remark || "—"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{m.attachments.map((a) => a.name).join("、") || "—"}</TableCell>
                  <TableCell>
                    <StatusBadge status={forwardLabel(m.forward_status)} />
                  </TableCell>
                  <TableCell className="ledger-operation sticky right-0 z-10 min-w-24 bg-card text-center group-hover:bg-muted">
                    {m.cases && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="whitespace-nowrap gap-1.5 text-primary"
                        onClick={() => {
                          const c = m.cases;
                          if (c) setEditing({ id: c.id, case_no: c.case_no, branch: c.branch, department: c.department, consult_lawyer: c.consult_lawyer, remark: c.remark });
                        }}
                      >
                        <Pencil className="size-3.5" />
                        编辑
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {ledger.isPending && <TableRow><TableCell colSpan={14} className="py-14 text-center text-muted-foreground">正在加载台账…</TableCell></TableRow>}
              {ledger.data && ledger.data.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={14} className="py-14 text-center text-sm text-muted-foreground">
                    {filtered ? "没有找到匹配的记录，请调整筛选条件" : "还没有往来记录。同步邮箱后，每封邮件都会自动记在这里。"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        {editing && <EditCaseDialog key={editing.id} info={editing} onClose={() => setEditing(null)} />}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-3 text-sm">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page - 1 }) })}>
              上一页
            </Button>
            <span className="text-muted-foreground">
              第 {page} / {pages} 页
            </span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page + 1 }) })}>
              下一页
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
