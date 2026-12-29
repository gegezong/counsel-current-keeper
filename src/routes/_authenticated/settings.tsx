import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteLawyer, getSettings, saveLawyer, saveSettings } from "@/lib/desk.functions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/desk";
import { StaffSettings } from "@/components/StaffSettings";
import { MailboxSettings } from "@/components/MailboxSettings";
import { BackupSettings } from "@/components/BackupSettings";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "系统设置 · 法务对接台" }, { name: "robots", content: "noindex" }] }),
  component: SettingsPage,
});

const split = (v: string) => v.split(/[,，;；\n]+/).map((s) => s.trim()).filter(Boolean);

interface Lawyer {
  id: string;
  name: string;
  firm: string;
  emails: string[];
  phone: string;
  aliases: string[];
  is_default: boolean;
}

function LawyerDialog({ lawyer, onClose }: { lawyer: Lawyer | null; onClose: () => void }) {
  const qc = useQueryClient();
  const save = useServerFn(saveLawyer);
  const [name, setName] = useState(lawyer?.name ?? "");
  const [firm, setFirm] = useState(lawyer?.firm ?? "");
  const [emails, setEmails] = useState(lawyer?.emails.join(", ") ?? "");
  const [phone, setPhone] = useState(lawyer?.phone ?? "");
  const [aliases, setAliases] = useState(lawyer?.aliases.join(", ") ?? "");
  const [isDefault, setIsDefault] = useState(lawyer?.is_default ?? false);
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: { ...(lawyer ? { id: lawyer.id } : {}), name, firm, emails: split(emails), phone, aliases: split(aliases), is_default: isDefault },
      }),
    onSuccess: () => {
      toast.success(lawyer ? "律师信息已更新" : "已添加律师");
      void qc.invalidateQueries({ queryKey: ["settings"] });
      void qc.invalidateQueries({ queryKey: ["queue"] });
      void qc.invalidateQueries({ queryKey: ["ledger"] });
      void qc.invalidateQueries({ queryKey: ["case"] });
      onClose();
    },
    onError: () => setError("保存失败：请填写律师姓名和至少一个正确的邮箱。"),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{lawyer ? "修改律师信息" : "添加律师"}</DialogTitle>
          <DialogDescription>这里填写的姓名、律所、邮箱和电话，在转发给员工时都会被自动隐去。</DialogDescription>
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
              <Label htmlFor="lawyer-name">律师姓名</Label>
              <Input id="lawyer-name" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：王勇" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lawyer-firm">律所</Label>
              <Input id="lawyer-firm" maxLength={80} value={firm} onChange={(e) => setFirm(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lawyer-emails">律师邮箱</Label>
            <Input id="lawyer-emails" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="lawyer@lawfirm.com" />
            <p className="text-xs text-muted-foreground">多个邮箱用逗号分隔（如律师助理）。第一个邮箱是收件邮箱。</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lawyer-phone">电话</Label>
            <Input id="lawyer-phone" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lawyer-aliases">其他需要隐去的名称</Label>
            <Input id="lawyer-aliases" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="助理姓名、英文名等，用逗号分隔" />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="lawyer-default" checked={isDefault} onCheckedChange={(v) => setIsDefault(v === true)} />
            <Label htmlFor="lawyer-default" className="font-normal">
              设为默认律师（员工来信默认转给这位律师）
            </Label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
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

function SettingsPage() {
  const qc = useQueryClient();
  const fetchSettings = useServerFn(getSettings);
  const save = useServerFn(saveSettings);
  const remove = useServerFn(deleteLawyer);
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => fetchSettings() });
  const [domains, setDomains] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Lawyer | "new" | null>(null);
  const [removing, setRemoving] = useState<Lawyer | null>(null);

  useEffect(() => {
    if (settings.data) setDomains(settings.data.internal_domains.join(", "));
  }, [settings.data]);

  const mutation = useMutation({
    mutationFn: () => save({ data: { internal_domains: split(domains).map((d) => d.replace(/^@/, "")) } }),
    onSuccess: () => {
      setError(null);
      toast.success("设置已保存");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: () => setError("保存失败：请检查公司域名格式（如 company.com）。"),
  });
  const removal = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("已删除");
      setRemoving(null);
      void qc.invalidateQueries({ queryKey: ["settings"] });
      void qc.invalidateQueries({ queryKey: ["queue"] });
      void qc.invalidateQueries({ queryKey: ["ledger"] });
      void qc.invalidateQueries({ queryKey: ["case"] });
    },
    onError: () => toast.error("删除失败，请重试"),
  });
  const lawyers = settings.data?.lawyers ?? [];

  return (
    <div>
      <PageHeader title="系统设置" desc="管理对接邮箱、对接人、律师和公司域名，邮件才能被正确识别" />
      <div className="mx-auto max-w-2xl space-y-6 px-6 py-8">
        {settings.isError && <p className="text-sm text-destructive">加载失败，请刷新页面重试。</p>}
        <section className="space-y-4 rounded-lg border bg-card p-6 shadow-paper">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <h2 className="font-serif text-lg font-semibold">法律顾问</h2>
            <Button size="sm" className="gap-1.5" disabled={!settings.data} onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              添加律师
            </Button>
          </div>
          {settings.data && lawyers.length === 0 && (
            <p className="text-sm text-muted-foreground">还没有律师。添加后，系统才能识别律师回信并生成转发草稿。</p>
          )}
          <ul className="divide-y">
            {lawyers.map((l) => (
              <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{l.name}</span>
                    {l.is_default && <span className="shrink-0 rounded bg-accent px-1.5 py-0.5 text-xs font-normal text-primary">默认</span>}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{[l.firm, l.emails.join("、"), l.phone].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setEditing(l)}>
                    <Pencil className="size-3.5" />
                    修改
                  </Button>
                  <Button variant="ghost" size="sm" className="gap-1.5 text-destructive" onClick={() => setRemoving(l)}>
                    <Trash2 className="size-3.5" />
                    删除
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <MailboxSettings lastSyncedAt={settings.data?.last_synced_at ?? null} />

        <StaffSettings />
        <BackupSettings />

        <form
          className="space-y-5 rounded-lg border bg-card p-6 shadow-paper"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <h2 className="font-serif text-lg font-semibold">公司内部</h2>
          <div className="space-y-1.5">
            <Label htmlFor="domains">公司邮箱域名</Label>
            <Input disabled={!settings.data} id="domains" value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="company.com" />
            <p className="text-xs text-muted-foreground">只有来自这些域名的邮件才会被当作员工来信。留空时，所有非律师的来信都会进入待确认。</p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={mutation.isPending || !settings.data}>
            {mutation.isPending ? "保存中…" : "保存设置"}
          </Button>
        </form>
      </div>

      {editing && <LawyerDialog lawyer={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除律师“{removing?.name}”？</AlertDialogTitle>
            <AlertDialogDescription>删除后，这位律师发来的邮件不再被识别为律师回信，其信息也不再自动隐去。已有的台账记录不受影响。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={removal.isPending} onClick={() => removing && removal.mutate(removing.id)}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
