import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable-client";
import { getSettings, saveSettings } from "@/lib/desk.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/desk";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "系统设置 · 法务对接台" }, { name: "robots", content: "noindex" }] }),
  component: SettingsPage,
});

const split = (v: string) => v.split(/[,，;；\n]+/).map((s) => s.trim()).filter(Boolean);

function SettingsPage() {
  const { data: session } = lovable.auth.useSession();
  const qc = useQueryClient();
  const fetchSettings = useServerFn(getSettings);
  const save = useServerFn(saveSettings);
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => fetchSettings(), enabled: !!session });
  const [name, setName] = useState("");
  const [emails, setEmails] = useState("");
  const [aliases, setAliases] = useState("");
  const [domains, setDomains] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings.data) return;
    setName(settings.data.lawyer_name);
    setEmails(settings.data.lawyer_emails.join(", "));
    setAliases(settings.data.lawyer_aliases.join(", "));
    setDomains(settings.data.internal_domains.join(", "));
  }, [settings.data]);

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          lawyer_name: name,
          lawyer_emails: split(emails),
          lawyer_aliases: split(aliases),
          internal_domains: split(domains).map((d) => d.replace(/^@/, "")),
        },
      }),
    onSuccess: () => {
      setError(null);
      toast.success("设置已保存");
      void qc.invalidateQueries({ queryKey: ["settings"] });
      void qc.invalidateQueries({ queryKey: ["queue"] });
    },
    onError: () => setError("保存失败：请至少填写一个正确的律师邮箱，并检查公司域名格式（如 company.com）。"),
  });

  return (
    <div>
      <PageHeader title="系统设置" desc="告诉系统谁是律师、哪些是公司同事，邮件才能被正确识别" />
      <form
        className="mx-auto max-w-2xl space-y-6 px-6 py-8"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        {settings.isError && <p className="text-sm text-destructive">加载失败，请刷新页面重试。</p>}
        <fieldset className="space-y-5 rounded-lg border bg-card p-6 shadow-paper">
          <legend className="px-2 font-serif text-lg font-semibold">法律顾问</legend>
          <div className="space-y-1.5">
            <Label htmlFor="lawyer-name">律师姓名</Label>
            <Input disabled={!settings.data} id="lawyer-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：王建国" />
            <p className="text-xs text-muted-foreground">用于给律师的称呼；转发给员工时会自动替换为“法律顾问”。</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lawyer-emails">律师邮箱</Label>
            <Input disabled={!settings.data} id="lawyer-emails" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="lawyer@lawfirm.com" />
            <p className="text-xs text-muted-foreground">多个邮箱用逗号分隔（如律师助理）。第一个邮箱是默认收件人。</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lawyer-aliases">其他需要隐去的名称</Label>
            <Input disabled={!settings.data} id="lawyer-aliases" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="律所名称、助理姓名等，用逗号分隔" />
          </div>
        </fieldset>
        <fieldset className="space-y-5 rounded-lg border bg-card p-6 shadow-paper">
          <legend className="px-2 font-serif text-lg font-semibold">公司内部</legend>
          <div className="space-y-1.5">
            <Label htmlFor="domains">公司邮箱域名</Label>
            <Input disabled={!settings.data} id="domains" value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="company.com" />
            <p className="text-xs text-muted-foreground">
              只有来自这些域名的邮件才会被当作员工来信。留空时，所有非律师的来信都会进入待确认。
            </p>
          </div>
        </fieldset>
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
  );
}
