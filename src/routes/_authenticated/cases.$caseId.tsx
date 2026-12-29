import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Download, Paperclip, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { archiveCaseEvidence, closeCase, getCase } from "@/lib/desk.functions";
import { canPreview } from "@/lib/mail-evidence";
import { RemarkImages } from "@/components/RemarkImages";
import { Button } from "@/components/ui/button";
import { DirectionBadge, PageHeader, StatusBadge, forwardLabel, formatTime } from "@/components/desk";

export const Route = createFileRoute("/_authenticated/cases/$caseId")({
  head: () => ({ meta: [{ title: "事项详情 · 法务对接台" }, { name: "description", content: "查看事项沟通人员、原始邮件与图片附件留存。" }, { property: "og:title", content: "事项详情 · 法务对接台" }, { property: "og:description", content: "法务邮件沟通证据记录" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: CasePage,
});

function CasePage() {
  const { caseId } = Route.useParams();
  const qc = useQueryClient();
  const fetchCase = useServerFn(getCase);
  const close = useServerFn(closeCase);
  const archive = useServerFn(archiveCaseEvidence);
  const query = useQuery({ queryKey: ["case", caseId], queryFn: () => fetchCase({ data: { id: caseId } }) });
  const toggle = useMutation({
    mutationFn: (closed: boolean) => close({ data: { id: caseId, closed } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["case", caseId] }); void qc.invalidateQueries({ queryKey: ["queue"] }); },
    onError: () => toast.error("更新失败，请重试"),
  });
  const saveEvidence = useMutation({
    mutationFn: async () => {
      let failed = 0;
      for (const m of query.data?.mails ?? []) {
        const result = await archive({ data: { id: caseId, mailId: m.id } });
        failed += result.failed;
      }
      return failed;
    },
    onSuccess: (failed) => { toast[failed ? "warning" : "success"](failed ? `有 ${failed} 个文件未保存，请查看记录中的提示` : "邮件图片和附件检查完成"); },
    onError: () => toast.error("补存未完成，原邮件可能已删除或邮箱连接失效，请检查后重试"),
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["case", caseId] }); },
  });
  const c = query.data?.case;
  const mails = query.data?.mails ?? [];
  const lawyers = [...new Set(mails.filter((m) => m.kind === "lawyer_reply").map((m) => `${m.from_name || "未提供姓名"} · ${m.from_email}`))];

  return (
    <div>
      <PageHeader title={c ? c.subject : "事项详情"} desc={c ? `${c.case_no} · ${c.category}` : undefined}
        actions={c && <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate(c.status !== "已办结")}>{c.status === "已办结" ? "重新打开" : "标记为已办结"}</Button>} />
      <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <Link to="/ledger" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />返回台账</Link>
        {query.isError && <p className="text-sm text-destructive">加载失败，请刷新页面重试。</p>}
        {query.data && !c && <p className="text-sm text-muted-foreground">没有找到这个事项。</p>}
        {c && <section aria-label="沟通人员信息" className="rounded-xl border bg-card p-5 shadow-paper">
          <div className="mb-4 flex flex-wrap items-center gap-3"><h2 className="font-serif text-lg font-semibold">沟通人员信息</h2><StatusBadge status={c.status} /></div>
          <div className="grid gap-5 text-sm sm:grid-cols-2">
            <div><p className="mb-1 text-xs text-muted-foreground">内部员工 · 咨询人</p><p className="font-medium">{c.requester_name || "未提供姓名"}</p><p className="mt-1 break-all text-muted-foreground">{c.requester_email || "未记录邮箱"}</p><p className="mt-2 text-xs text-muted-foreground">{c.branch || "未填写分公司"} · {c.department || "未填写部门"}</p></div>
            <div><p className="mb-1 text-xs text-muted-foreground">咨询律师</p><p className="font-medium">{c.consult_lawyer || "未填写姓名"}</p>{lawyers.length > 0 ? lawyers.map((l) => <p key={l} className="mt-1 break-all text-muted-foreground">回信发件人：{l}</p>) : <p className="mt-1 break-all text-muted-foreground">转发邮箱：{[...new Set(mails.filter((m) => m.kind === "employee_request").flatMap((m) => m.forward_to))].join("；") || "尚未指定"}</p>}</div>
          </div>
          <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">姓名以已存台账和邮件发件信息为准；原始联系方式仅供法务对接人追踪，不会加入发给员工的内容。</p>
        </section>}
        {c && <section className="space-y-4 rounded-xl border bg-card p-5"><h2 className="font-serif text-lg font-semibold">台账备注</h2><p className="whitespace-pre-wrap text-sm leading-6">{c.remark || "暂无文字备注"}</p><RemarkImages caseId={c.id} /></section>}
        {c && <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-serif text-lg font-semibold">沟通证据记录 <span className="text-sm font-normal text-muted-foreground">{mails.length} 封邮件</span></h2><p className="mt-1 text-xs text-muted-foreground">保留原始正文、收发信息及文件；旧邮件可重新检查并补存。</p></div>
          <Button variant="outline" disabled={saveEvidence.isPending || mails.length === 0} onClick={() => saveEvidence.mutate()}><ShieldCheck className="mr-2 size-4" />{saveEvidence.isPending ? "正在检查并保存…" : "补存 / 重试邮件文件"}</Button>
        </div>}
        <ol className="space-y-5 border-l-2 border-border pl-5">
          {mails.map((m) => <li key={m.id} className="relative rounded-xl border bg-card p-5 shadow-paper">
            <span className="absolute -left-[27px] top-6 size-3 rounded-full border-2 border-background bg-seal" />
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><DirectionBadge kind={m.kind} /><span>{formatTime(m.received_at)} 收到</span><StatusBadge status={forwardLabel(m.forward_status)} />{m.forwarded_at && <span>{formatTime(m.forwarded_at)} 转发</span>}</div>
            <h3 className="mt-4 font-medium">{m.subject || "（无主题）"}</h3>
            <dl className="mt-3 grid grid-cols-[5rem_minmax(0,1fr)] gap-x-2 gap-y-2 rounded-lg bg-muted/40 p-3 text-sm">
              <dt className="text-muted-foreground">{m.kind === "lawyer_reply" ? "律师发件人" : "员工发件人"}</dt><dd className="break-all">{m.from_name || "未提供姓名"} &lt;{m.from_email}&gt;</dd>
              <dt className="text-muted-foreground">原始收件人</dt><dd className="break-all">{m.originalTo.map((a) => `${a.name ? a.name + " · " : ""}${a.address}`).join("；") || "旧记录尚未保存，点击补存获取"}</dd>
              {m.originalCc.length > 0 && <><dt className="text-muted-foreground">原始抄送</dt><dd className="break-all">{m.originalCc.map((a) => `${a.name ? a.name + " · " : ""}${a.address}`).join("；")}</dd></>}
              <dt className="text-muted-foreground">{m.forward_status === "sent" ? "已转发至" : "计划转发至"}</dt><dd className="break-all">{m.forward_to.join("；") || "尚未指定"}</dd>
            </dl>
            <p className="mt-3 text-sm leading-6">{m.ai_summary}</p>
            <details className="mt-4 text-sm"><summary className="cursor-pointer font-medium">查看原始邮件正文</summary><pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-background p-4 font-sans text-sm leading-6">{m.body_text || "（正文为空）"}</pre></details>
            <section aria-label={`邮件图片与附件 ${m.id}`} className="mt-4 border-t pt-4">
              <h4 className="flex items-center gap-2 text-sm font-medium"><Paperclip className="size-4" />图片与附件 <span className="text-xs font-normal text-muted-foreground">{m.attachments.length} 个</span></h4>
              {m.attachments.length === 0 && <p className="mt-2 text-xs text-muted-foreground">{m.evidence_checked_at ? "已检查：本封邮件没有图片或附件。" : "旧记录尚未检查内嵌图片，请点击上方补存。"}</p>}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {m.attachments.map((f, i) => {
                  const url = `/api/evidence/${encodeURIComponent(m.id)}/${encodeURIComponent(f.id)}`;
                  return <div key={f.id || i} className="min-w-0 rounded-lg border bg-background p-3">
                    {f.storagePath && canPreview(f) && <img src={`${url}?preview=1`} alt={f.name} loading="lazy" width={400} height={240} className="mb-3 h-44 w-full rounded object-contain bg-muted" />}
                    <p className="break-all text-sm font-medium">{f.name}</p><p className="mt-1 text-xs text-muted-foreground">{f.isInline ? "邮件内嵌图片 / 文件" : "附件"} · {(f.size / 1024).toFixed(1)} KB · {f.storagePath ? "已留存" : "未留存"}</p>
                    {f.storagePath ? <><a href={url} download className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary underline underline-offset-4"><Download className="size-4" />下载原文件</a><details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">文件校验值 SHA-256</summary><p className="mt-1 break-all">{f.sha256}</p></details></> : <p className="mt-2 text-xs text-destructive">{f.error || "旧记录仅保存文件名，请点击补存。"}</p>}
                  </div>;
                })}
              </div>
            </section>
            <details className="mt-4 text-sm"><summary className="cursor-pointer text-muted-foreground hover:text-foreground">{m.forward_status === "sent" ? "查看已转发的内容" : "查看草稿"}</summary><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border bg-background p-3 font-sans text-sm leading-6">{m.forward_body}</pre></details>
          </li>)}
        </ol>
      </div>
    </div>
  );
}
