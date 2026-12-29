import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable-client";
import { inviteStaff, listStaff, renameStaff, setStaffEnabled } from "@/lib/staff.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

type Person = { id: string; name: string; email: string; enabled: boolean; self: boolean };

export function StaffSettings() {
  const { data: session } = lovable.auth.useSession();
  const qc = useQueryClient();
  const fetchStaff = useServerFn(listStaff);
  const invite = useServerFn(inviteStaff);
  const rename = useServerFn(renameStaff);
  const changeState = useServerFn(setStaffEnabled);
  const [dialog, setDialog] = useState<Person | "invite" | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Person | null>(null);
  const staff = useInfiniteQuery({
    queryKey: ["staff"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => fetchStaff({ data: pageParam ? { pageToken: pageParam } : {} }),
    getNextPageParam: (last) => last.nextPageToken ?? undefined,
    enabled: !!session,
  });
  const save = useMutation({
    mutationFn: () => dialog === "invite" ? invite({ data: { email: value } }) : rename({ data: { id: (dialog as Person).id, name: value } }),
    onSuccess: (result) => {
      if (!result.ok) { setError(result.error); return; }
      toast.success(dialog === "invite" ? "邀请已发送，请对方查收邮件；接受邀请后会出现在名单中。" : "姓名已更新");
      setDialog(null);
      void qc.invalidateQueries({ queryKey: ["staff"] });
    },
    onError: () => setError("操作失败，请检查输入并重试。"),
  });
  const state = useMutation({
    mutationFn: (person: Person) => changeState({ data: { id: person.id, enabled: !person.enabled } }),
    onSuccess: (result) => {
      if (result.error) toast.error(result.error);
      else toast.success("人员状态已更新");
      setConfirm(null);
      void qc.invalidateQueries({ queryKey: ["staff"] });
    },
    onError: () => toast.error("操作失败，请重试"),
  });
  return (
    <section className="space-y-4 rounded-lg border bg-card p-6 shadow-paper" aria-label="法务对接人管理">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="font-serif text-lg font-semibold">法务对接人</h2>
        <Button size="sm" className="gap-1.5" onClick={() => { setValue(""); setError(null); setDialog("invite"); }}>
          <Plus className="size-4" />邀请对接人
        </Button>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">每位对接人使用自己的账号登录，共同处理同一个统一 Outlook 邮箱。所有对接人都能确认发送邮件、查看台账及管理系统设置。</p>
      <p className="text-xs leading-5 text-muted-foreground">邀请需要从正式网站发送，预览页面不能发送邀请。换人时先邀请新对接人，再停用离职人员；已有邮件和台账不会删除。</p>
      {staff.isPending && <p className="text-sm text-muted-foreground">正在加载人员名单…</p>}
      {staff.isError && <div role="alert" className="text-sm text-destructive">人员名单加载失败。<Button variant="link" onClick={() => void staff.refetch()}>重试</Button></div>}
      <ul className="divide-y">
        {staff.data?.pages.flatMap((page) => page.users).map((person) => (
          <li key={person.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">{person.name || person.email || "未设置姓名"}{person.self ? "（您）" : ""}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{person.email || "未提供邮箱"} · {person.enabled ? "已启用" : "已停用"}</p>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button variant="ghost" size="sm" onClick={() => { setValue(person.name); setError(null); setDialog(person); }}>修改姓名</Button>
              <Button variant="ghost" size="sm" disabled={person.self || state.isPending} onClick={() => setConfirm(person)}>{person.enabled ? "停用" : "启用"}</Button>
            </div>
          </li>
        ))}
      </ul>
      {staff.hasNextPage && <Button variant="outline" disabled={staff.isFetchingNextPage} onClick={() => void staff.fetchNextPage()}>加载更多人员</Button>}
      <Dialog open={!!dialog} onOpenChange={(open) => { if (!open) setDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog === "invite" ? "邀请对接人" : "修改对接人姓名"}</DialogTitle>
            <DialogDescription>{dialog === "invite" ? "填写同事的登录邮箱。对方接受邮件邀请后，即可与您共同处理统一邮箱里的来信。" : "登录邮箱不在这里修改；如需换邮箱，请邀请新邮箱并停用旧账号。"}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="space-y-2">
              <Label htmlFor="staff-value">{dialog === "invite" ? "登录邮箱" : "对接人姓名"}</Label>
              <Input id="staff-value" type={dialog === "invite" ? "email" : "text"} required maxLength={dialog === "invite" ? 255 : 80} value={value} onChange={(e) => setValue(e.target.value)} />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>取消</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? "处理中…" : dialog === "invite" ? "发送邀请" : "保存姓名"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!confirm} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.enabled ? "停用" : "启用"}对接人“{confirm?.name || confirm?.email}”？</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.enabled ? "停用后将结束该人员的登录，并禁止其再次登录。已处理的邮件与台账会保留。" : "启用后，该人员可以重新登录并处理统一邮箱里的来信。"}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={state.isPending} onClick={(e) => { e.preventDefault(); if (confirm) state.mutate(confirm); }}>{state.isPending ? "处理中…" : "确认"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
