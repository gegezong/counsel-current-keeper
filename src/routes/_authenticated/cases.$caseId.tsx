import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft } from "lucide-react";
import { lovable } from "@/integrations/lovable-client";
import { closeCase, getCase } from "@/lib/desk.functions";
import { Button } from "@/components/ui/button";
import { DirectionBadge, Files, PageHeader, StatusBadge, forwardLabel, formatTime } from "@/components/desk";

export const Route = createFileRoute("/_authenticated/cases/$caseId")({
  head: () => ({ meta: [{ title: "事项详情 · 法务对接台" }, { name: "robots", content: "noindex" }] }),
  component: CasePage,
});

function CasePage() {
  const { caseId } = Route.useParams();
  const { data: session } = lovable.auth.useSession();
  const qc = useQueryClient();
  const fetchCase = useServerFn(getCase);
  const close = useServerFn(closeCase);
  const query = useQuery({ queryKey: ["case", caseId], queryFn: () => fetchCase({ data: { id: caseId } }), enabled: !!session });
  const toggle = useMutation({
    mutationFn: (closed: boolean) => close({ data: { id: caseId, closed } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["case", caseId] });
      void qc.invalidateQueries({ queryKey: ["queue"] });
    },
  });
  const c = query.data?.case;

  return (
    <div>
      <PageHeader
        title={c ? c.subject : "事项详情"}
        desc={c ? `${c.case_no} · 提交人：${c.requester_name} · ${c.category}` : undefined}
        actions={
          c && (
            <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate(c.status !== "已办结")}>
              {c.status === "已办结" ? "重新打开" : "标记为已办结"}
            </Button>
          )
        }
      />
      <div className="mx-auto max-w-3xl space-y-5 px-6 py-8">
        <Link to="/ledger" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          返回台账
        </Link>
        {query.isError && <p className="text-sm text-destructive">加载失败，请刷新页面重试。</p>}
        {query.data && !c && <p className="text-sm text-muted-foreground">没有找到这个事项。</p>}
        {c && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-sm">
            <StatusBadge status={c.status} />
            <span className="min-w-0 text-muted-foreground">{c.summary}</span>
          </div>
        )}
        <ol className="space-y-4 border-l-2 border-border pl-5">
          {query.data?.mails.map((m) => (
            <li key={m.id} className="relative rounded-lg border bg-card p-4 shadow-paper">
              <span className="absolute -left-[27px] top-5 size-3 rounded-full border-2 border-background bg-seal" />
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <DirectionBadge kind={m.kind} />
                <span>{formatTime(m.received_at)} 收到</span>
                <StatusBadge status={forwardLabel(m.forward_status)} />
                {m.forwarded_at && <span>{formatTime(m.forwarded_at)} 转发</span>}
              </div>
              <p className="mt-3 text-sm leading-6">{m.ai_summary}</p>
              <div className="mt-3">
                <Files files={m.attachments} />
              </div>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  {m.forward_status === "sent" ? "查看已转发的内容" : "查看草稿"}
                </summary>
                <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border bg-background p-3 font-sans text-sm leading-6">
                  {m.forward_body}
                </pre>
              </details>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
