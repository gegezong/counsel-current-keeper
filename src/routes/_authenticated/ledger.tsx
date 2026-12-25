import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Download, Search } from "lucide-react";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable-client";
import { exportLedger, getLedger } from "@/lib/desk.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DirectionBadge, PageHeader, StatusBadge, forwardLabel, formatTime } from "@/components/desk";

export const Route = createFileRoute("/_authenticated/ledger")({
  validateSearch: (s: Record<string, unknown>): { q?: string; page?: number } => {
    const q = s["q"];
    const page = Number(s["page"]);
    return {
      ...(typeof q === "string" && q ? { q } : {}),
      ...(Number.isInteger(page) && page > 1 ? { page } : {}),
    };
  },
  head: () => ({ meta: [{ title: "沟通台账 · 法务对接台" }, { name: "robots", content: "noindex" }] }),
  component: LedgerPage,
});

function LedgerPage() {
  const { data: session } = lovable.auth.useSession();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? "";
  const page = search.page ?? 1;
  const [text, setText] = useState(q);
  const [exporting, setExporting] = useState(false);
  const fetchLedger = useServerFn(getLedger);
  const fetchAll = useServerFn(exportLedger);
  const ledger = useQuery({
    queryKey: ["ledger", q, page],
    queryFn: () => fetchLedger({ data: { q, page } }),
    enabled: !!session,
  });
  const total = ledger.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (ledger.data?.pageSize ?? 30)));

  async function download() {
    setExporting(true);
    try {
      const rows = await fetchAll();
      const { default: writeExcelFile } = await import("write-excel-file/browser");
      const header = ["事项编号", "方向", "时间", "提交人", "发件人", "收件人", "主题", "内容摘要", "文件", "类别", "状态", "转发时间"];
      const sheet = [
        header.map((value) => ({ value, fontWeight: "bold" as const })),
        ...rows.map((r) =>
          [r.case_no, r.direction, formatTime(r.received_at), r.requester, r.from, r.to, r.subject, r.summary, r.files, r.category, r.status, r.forwarded_at ? formatTime(r.forwarded_at) : ""].map(
            (value) => ({ value }),
          ),
        ),
      ];
      const blob = await writeExcelFile(sheet, {
        columns: [14, 12, 18, 12, 28, 24, 32, 48, 30, 12, 10, 18].map((width) => ({ width })),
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
        desc={`共 ${total} 条往来记录，自动生成，无需手工登记`}
        actions={
          <Button variant="outline" onClick={() => void download()} disabled={exporting} className="gap-2">
            <Download className="size-4" />
            {exporting ? "导出中…" : "导出 Excel"}
          </Button>
        }
      />
      <div className="space-y-4 px-6 py-8 lg:px-10">
        <form
          className="flex max-w-md gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void navigate({ to: ".", search: text.trim() ? { q: text.trim() } : {} });
          }}
        >
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="搜索主题、人员、内容" className="pl-9" aria-label="搜索台账" />
          </div>
          <Button type="submit" variant="secondary">
            搜索
          </Button>
        </form>
        {ledger.isError && <p className="text-sm text-destructive">加载失败，请刷新页面重试。</p>}
        <div className="overflow-x-auto rounded-lg border bg-card shadow-paper">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap">时间</TableHead>
                <TableHead className="whitespace-nowrap">事项编号</TableHead>
                <TableHead>方向</TableHead>
                <TableHead>人员</TableHead>
                <TableHead className="min-w-64">主题与内容</TableHead>
                <TableHead className="min-w-40">文件</TableHead>
                <TableHead>状态</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ledger.data?.rows.map((m) => (
                <TableRow key={m.id}>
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
                  <TableCell className="whitespace-nowrap text-sm">{m.cases?.requester_name ?? (m.kind === "lawyer_reply" ? "—" : m.from_name)}</TableCell>
                  <TableCell>
                    <p className="text-sm font-medium">{m.cases?.subject ?? m.subject}</p>
                    <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{m.ai_summary}</p>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{m.attachments.map((a) => a.name).join("、") || "—"}</TableCell>
                  <TableCell>
                    <StatusBadge status={forwardLabel(m.forward_status)} />
                  </TableCell>
                </TableRow>
              ))}
              {ledger.data && ledger.data.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-14 text-center text-sm text-muted-foreground">
                    {q ? "没有找到匹配的记录" : "还没有往来记录。同步邮箱后，每封邮件都会自动记在这里。"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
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
