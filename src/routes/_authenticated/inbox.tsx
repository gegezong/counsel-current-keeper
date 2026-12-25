import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable-client";
import { approveMail, assignCase, getQueue, skipMail, syncMailbox } from "@/lib/desk.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DirectionBadge, Files, PageHeader, formatTime } from "@/components/desk";

export const Route = createFileRoute("/_authenticated/inbox")({
  head: () => ({ meta: [{ title: "待确认 · 法务对接台" }, { name: "robots", content: "noindex" }] }),
  component: InboxPage,
});

type Queue = Awaited<ReturnType<typeof getQueue>>;
type QueueMail = Queue["mails"][number];

function InboxPage() {
  const { data: session } = lovable.auth.useSession();
  const fetchQueue = useServerFn(getQueue);
  const sync = useServerFn(syncMailbox);
  const qc = useQueryClient();
  const queue = useQuery({ queryKey: ["queue"], queryFn: () => fetchQueue(), enabled: !!session });

  const syncMutation = useMutation({
    mutationFn: () => sync(),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["queue"] });
      void qc.invalidateQueries({ queryKey: ["ledger"] });
      if (r.needsSetup) toast.info("请先在“系统设置”里填写律师邮箱");
      else if (!r.ok) toast.error(r.error ?? "同步失败");
      else toast.success(r.added > 0 ? `发现 ${r.added} 封新邮件` : "没有新邮件");
    },
    onError: () => toast.error("同步失败，请稍后重试"),
  });

  const data = queue.data;
  return (
    <div>
      <PageHeader
        title="待确认"
        desc={data ? `上次同步：${formatTime(data.lastSyncedAt)}` : "系统已为每封来信准备好转发草稿"}
        actions={
          <Button onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending} className="gap-2">
            <RefreshCw className={`size-4 ${syncMutation.isPending ? "animate-spin" : ""}`} />
            {syncMutation.isPending ? "同步中…" : "同步邮箱"}
          </Button>
        }
      />
      <div className="mx-auto max-w-6xl space-y-5 px-6 py-8 lg:px-10">
        {queue.isError && <p className="text-sm text-destructive">加载失败，请刷新页面重试。</p>}
        {data && !data.configured && (
          <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
            <p>
              还没有填写律师的邮箱，系统暂时无法识别邮件。
              <Link to="/settings" className="ml-1 font-medium text-primary underline">
                去设置
              </Link>
            </p>
          </div>
        )}
        {data?.lastSyncError && (
          <p className="rounded-lg border border-destructive/30 bg-seal-soft p-4 text-sm text-destructive">
            上次同步邮箱出错，请点击“同步邮箱”重试。
          </p>
        )}
        {queue.isLoading && <p className="text-sm text-muted-foreground">加载中…</p>}
        {data && data.mails.length === 0 && (
          <div className="rounded-lg border border-dashed bg-card px-6 py-16 text-center">
            <CheckCircle2 className="mx-auto size-10 text-success" />
            <h2 className="mt-4 font-serif text-xl font-semibold">全部处理完毕</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              有新的员工来信或律师回信时，会出现在这里等您确认。
            </p>
          </div>
        )}
        {data?.mails.map((m) => <MailCard key={m.id} mail={m} openCases={data.openCases} />)}
      </div>
    </div>
  );
}

function MailCard({ mail, openCases }: { mail: QueueMail; openCases: Queue["openCases"] }) {
  const qc = useQueryClient();
  const approve = useServerFn(approveMail);
  const skip = useServerFn(skipMail);
  const assign = useServerFn(assignCase);
  const [to, setTo] = useState(mail.forward_to.join(", "));
  const [subject, setSubject] = useState(mail.forward_subject);
  const [body, setBody] = useState(mail.forward_body);
  const [error, setError] = useState<string | null>(null);
  const isLawyer = mail.kind === "lawyer_reply";
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["queue"] });
    void qc.invalidateQueries({ queryKey: ["ledger"] });
    void qc.invalidateQueries({ queryKey: ["case"] });
  };

  const send = useMutation({
    mutationFn: () =>
      approve({
        data: { id: mail.id, to: to.split(/[,，;；\s]+/).filter(Boolean), subject, body },
      }),
    onSuccess: (r) => {
      if (r.ok) {
        toast.success(isLawyer ? "已转发给员工，并记入台账" : "已发送给律师，并记入台账");
        refresh();
      } else setError(r.error);
    },
    onError: () => setError("请检查收件人邮箱、主题和正文是否填写正确"),
  });
  const skipMutation = useMutation({
    mutationFn: () => skip({ data: { id: mail.id } }),
    onSuccess: () => {
      toast("已忽略这封邮件");
      refresh();
    },
  });
  const assignMutation = useMutation({
    mutationFn: (caseId: string) => assign({ data: { mailId: mail.id, caseId } }),
    onSuccess: (r) => {
      if (r.ok) refresh();
      else setError(r.error);
    },
  });

  const busy = send.isPending || skipMutation.isPending || mail.forward_status === "sending";
  return (
    <article className="overflow-hidden rounded-lg border bg-card shadow-paper">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-muted/50 px-5 py-3 text-sm">
        <DirectionBadge kind={mail.kind} />
        {mail.cases && (
          <Link to="/cases/$caseId" params={{ caseId: mail.cases.id }} className="font-mono text-xs text-primary underline">
            {mail.cases.case_no}
          </Link>
        )}
        <span className="min-w-0 truncate font-medium">{mail.cases?.subject ?? mail.subject}</span>
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{formatTime(mail.received_at)}</span>
      </div>
      <div className="grid gap-0 lg:grid-cols-2">
        <section className="min-w-0 space-y-3 border-b p-5 lg:border-b-0 lg:border-r">
          <h3 className="text-xs font-medium tracking-widest text-muted-foreground">收到的来信</h3>
          <p className="text-sm">
            <span className="text-muted-foreground">发件人：</span>
            {isLawyer ? "法律顾问" : `${mail.from_name}（${mail.from_email}）`}
          </p>
          {mail.ai_summary && (
            <p className="rounded-md bg-accent px-3 py-2 text-sm leading-6">
              <span className="font-medium">AI 摘要：</span>
              {mail.ai_summary}
            </p>
          )}
          {mail.ai_note && (
            <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {mail.ai_note}
            </p>
          )}
          <Files files={mail.attachments} />
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">查看原文</summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-md border bg-background p-3 font-sans text-sm leading-6">
              {mail.body_text || "（无正文）"}
            </pre>
          </details>
        </section>
        <section className="min-w-0 space-y-3 p-5">
          <h3 className="text-xs font-medium tracking-widest text-muted-foreground">
            {isLawyer ? "转发给员工的草稿（已隐去律师信息）" : "发给律师的草稿"}
          </h3>
          {isLawyer && !mail.case_id ? (
            <div className="space-y-2">
              <Label>这封回信属于哪个事项？</Label>
              <Select onValueChange={(v) => assignMutation.mutate(v)} disabled={assignMutation.isPending}>
                <SelectTrigger>
                  <SelectValue placeholder="选择事项" />
                </SelectTrigger>
                <SelectContent>
                  {openCases.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.case_no} · {c.subject}（{c.requester_name}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`to-${mail.id}`}>收件人</Label>
                <Input id={`to-${mail.id}`} value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`subject-${mail.id}`}>主题</Label>
                <Input id={`subject-${mail.id}`} value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`body-${mail.id}`}>正文</Label>
                <Textarea
                  id={`body-${mail.id}`}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={10}
                  className="text-sm leading-6"
                />
              </div>
              {mail.attachments.length > 0 && (
                <p className="text-xs text-muted-foreground">原邮件的 {mail.attachments.length} 个附件会一并转发。</p>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => skipMutation.mutate()} disabled={busy}>
              忽略
            </Button>
            <Button
              onClick={() => {
                setError(null);
                send.mutate();
              }}
              disabled={busy || !mail.case_id}
              className="gap-2"
            >
              <Send className="size-4" />
              {send.isPending ? "发送中…" : "确认发送"}
            </Button>
          </div>
        </section>
      </div>
    </article>
  );
}
