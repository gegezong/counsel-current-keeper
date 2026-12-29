import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mail, RefreshCw } from "lucide-react";
import { disconnectMailbox, getMailbox } from "@/lib/desk.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTime } from "@/components/desk";

const STEPS = [
  "在 Lovable 项目编辑器右上角打开 More → Connectors，把当前的 Microsoft Outlook 连接取消关联。",
  "新建一个 Microsoft Outlook 连接，在微软登录页用新的对接邮箱登录并同意授权。建议先在浏览器里退出其他微软账号，避免授权到别的邮箱。",
  "把新连接关联到本项目，然后重新发布一次，让正式网站也用上新邮箱。",
  "回到本页点“重新检测”，确认这里显示的已经是新邮箱。",
];

const DIRECT_STEPS = [
  "在这里点“断开当前邮箱”。已有的台账和事项全部保留。",
  "在浏览器里退出其他微软账号，然后点“连接微软邮箱”，用新的对接邮箱登录并同意授权。",
  "回到本页点“重新检测”，确认这里显示的已经是新邮箱。",
];

export function MailboxSettings({ lastSyncedAt }: { lastSyncedAt: string | null }) {
  const fetchMailbox = useServerFn(getMailbox);
  const mailbox = useQuery({ queryKey: ["mailbox"], queryFn: () => fetchMailbox() });
  const [open, setOpen] = useState(false);
  const info = mailbox.data;
  const direct = info?.direct === true;
  const runDisconnect = useServerFn(disconnectMailbox);
  const disconnect = useMutation({ mutationFn: () => runDisconnect(), onSuccess: () => void mailbox.refetch() });

  return (
    <section className="space-y-4 rounded-lg border bg-card p-6 shadow-paper" aria-label="对接邮箱">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="font-serif text-lg font-semibold">对接邮箱</h2>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" className="gap-1.5" disabled={mailbox.isFetching} onClick={() => void mailbox.refetch()}>
            <RefreshCw className="size-3.5" />
            {mailbox.isFetching ? "检测中…" : "重新检测"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            更换邮箱
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-md bg-accent/60 px-4 py-3">
        <Mail className="size-5 shrink-0 text-primary" />
        <div className="min-w-0">
          {mailbox.isPending && <p className="text-sm text-muted-foreground">正在检测当前连接的邮箱…</p>}
          {mailbox.isError && (
            <p role="alert" className="text-sm text-destructive">
              检测失败，请点“重新检测”。
            </p>
          )}
          {info && !info.connected && !direct && (
            <p role="alert" className="text-sm text-destructive">
              Outlook 邮箱未连接或授权已失效，系统暂时无法收发邮件。请按“更换邮箱”里的步骤重新连接。
            </p>
          )}
          {info && !info.connected && direct && !info.configured && (
            <p role="alert" className="text-sm text-destructive">
              还没有填写微软应用信息。请在服务器的配置文件里填写 MS_CLIENT_ID、MS_CLIENT_SECRET 和 APP_BASE_URL，重启后再回到这里连接邮箱。
            </p>
          )}
          {info && !info.connected && direct && info.configured && (
            <p role="alert" className="text-sm text-destructive">
              邮箱尚未连接或授权已失效，系统暂时无法收发邮件。请点下方“连接微软邮箱”。
            </p>
          )}
          {info?.connected && (
            <>
              <p className="truncate text-sm font-medium" data-testid="mailbox-address">
                {info.address ?? "已连接，但微软没有返回邮箱地址"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                已连接 · {lastSyncedAt ? `上次同步 ${formatTime(lastSyncedAt)}` : "尚未同步"}
              </p>
            </>
          )}
        </div>
      </div>
      {direct && info?.configured && !info.connected && (
        <Button asChild>
          <a href="/api/mail-auth/start">连接微软邮箱</a>
        </Button>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        员工和律师的邮件都发到这个邮箱，转发也从这个邮箱发出。它由 Outlook 授权决定，不能直接改写地址：微软要求新邮箱的所有人亲自登录授权一次。
      </p>
      {direct && (
        <p className="break-all text-xs leading-5 text-muted-foreground">
          本系统直接连接微软，不经过任何第三方。微软应用里登记的回调地址必须是：{info?.redirectUri}
        </p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>更换对接邮箱</DialogTitle>
            <DialogDescription>
              {direct ? "更换需要新邮箱的所有人登录微软账号并授权一次。" : "更换需要新邮箱的所有人登录微软账号并授权，由项目管理员在 Lovable 里操作一次即可。"}
            </DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
            {(direct ? DIRECT_STEPS : STEPS).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="text-xs leading-5 text-muted-foreground">
            更换后，系统只处理上次同步之后新邮箱收到的邮件；已有的台账和事项全部保留。请同时通知员工和律师改发到新邮箱。
          </p>
          <DialogFooter>
            {direct && info?.connected && (
              <Button variant="outline" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>
                断开当前邮箱
              </Button>
            )}
            <Button onClick={() => setOpen(false)}>知道了</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
