import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { addStaff, listStaff, renameStaff, resetStaffPassword, setStaffEnabled } from "@/lib/staff.functions";
import { isValidUsername } from "@/lib/staff-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

type Person = { id: string; username: string; name: string; enabled: boolean; pending: boolean; self: boolean };
type Confirm = { person: Person; action: "state" | "reset" };

export function StaffSettings() {
  const qc = useQueryClient();
  const fetchStaff = useServerFn(listStaff);
  const add = useServerFn(addStaff);
  const rename = useServerFn(renameStaff);
  const reset = useServerFn(resetStaffPassword);
  const changeState = useServerFn(setStaffEnabled);
  const [dialog, setDialog] = useState<Person | "add" | null>(null);
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [issued, setIssued] = useState<{ username: string; password: string } | null>(null);
  const staff = useQuery({ queryKey: ["staff"], queryFn: () => fetchStaff() });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["staff"] });

  const save = useMutation({
    mutationFn: async () => {
      if (dialog === "add") {
        const account = username.trim().toLowerCase();
        const result = await add({ data: { username: account, name } });
        return { ...result, username: account };
      }
      const result = await rename({ data: { id: (dialog as Person).id, name } });
      return { ...result, password: null, username: "" };
    },
    onSuccess: (result) => {
      if (!result.ok) { setError(result.error); return; }
      if (result.password) setIssued({ username: result.username, password: result.password });
      else toast.success("姓名已更新");
      setDialog(null);
      refresh();
    },
    onError: () => setError("操作失败，请检查输入并重试。"),
  });
  const act = useMutation({
    mutationFn: async ({ person, action }: Confirm) => {
      if (action === "reset") return { ...(await reset({ data: { id: person.id } })), username: person.username };
      return { ...(await changeState({ data: { id: person.id, enabled: !person.enabled } })), password: null, username: person.username };
    },
    onSuccess: (result) => {
      if (!result.ok) toast.error(result.error ?? "操作失败，请重试");
      else if (result.password) setIssued({ username: result.username, password: result.password });
      else toast.success("人员状态已更新");
      setConfirm(null);
      refresh();
    },
    onError: () => toast.error("操作失败，请重试"),
  });

  return (
    <section className="space-y-4 rounded-lg border bg-card p-6 shadow-paper" aria-label="法务对接人管理">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="font-serif text-lg font-semibold">法务对接人</h2>
        <Button size="sm" className="gap-1.5" onClick={() => { setUsername(""); setName(""); setError(null); setDialog("add"); }}>
          <Plus className="size-4" />添加对接人
        </Button>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">每位对接人用自己的登录账号和密码登录，共同处理同一个统一 Outlook 邮箱。所有对接人都能确认发送邮件、查看台账及管理系统设置。</p>
      <p className="text-xs leading-5 text-muted-foreground">添加后系统会生成一个一次性的初始密码，请转交给本人，对方首次登录时必须改成自己的密码。换人时先添加新对接人，再停用离职人员；已有邮件和台账不会删除。</p>
      {staff.isPending && <p className="text-sm text-muted-foreground">正在加载人员名单…</p>}
      {staff.isError && <div role="alert" className="text-sm text-destructive">人员名单加载失败。<Button variant="link" onClick={() => void staff.refetch()}>重试</Button></div>}
      <ul className="divide-y">
        {staff.data?.map((person) => (
          <li key={person.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{person.name || person.username}{person.self ? "（您）" : ""}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">登录账号：{person.username} · {person.enabled ? "已启用" : "已停用"}{person.pending ? " · 尚未修改初始密码" : ""}</p>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-1">
              <Button variant="ghost" size="sm" onClick={() => { setName(person.name); setError(null); setDialog(person); }}>修改姓名</Button>
              <Button variant="ghost" size="sm" disabled={person.self || act.isPending} onClick={() => setConfirm({ person, action: "reset" })}>重置密码</Button>
              <Button variant="ghost" size="sm" disabled={person.self || act.isPending} onClick={() => setConfirm({ person, action: "state" })}>{person.enabled ? "停用" : "启用"}</Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={!!dialog} onOpenChange={(open) => { if (!open) setDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog === "add" ? "添加对接人" : "修改对接人姓名"}</DialogTitle>
            <DialogDescription>{dialog === "add" ? "给这位同事定一个登录账号。保存后会显示一次性的初始密码，请当面或通过可靠方式转交。" : "登录账号不能修改；如需更换，请添加新账号并停用旧账号。"}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (dialog === "add" && !isValidUsername(username.trim().toLowerCase())) return setError("登录账号需为 3–40 位小写字母、数字、点、横线或下划线。");
              setError(null);
              save.mutate();
            }}
          >
            {dialog === "add" && (
              <div className="space-y-2">
                <Label htmlFor="staff-username">登录账号</Label>
                <Input id="staff-username" required maxLength={40} autoCapitalize="none" autoComplete="off" placeholder="例如 zhangsan" value={username} onChange={(e) => setUsername(e.target.value)} />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="staff-name">对接人姓名</Label>
              <Input id="staff-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>取消</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? "处理中…" : dialog === "add" ? "创建账号" : "保存姓名"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!issued} onOpenChange={(open) => { if (!open) setIssued(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>请记下初始密码</DialogTitle>
            <DialogDescription>这个密码只显示这一次，关闭后无法再查看。请转交给本人，对方首次登录时需要改成自己的密码。</DialogDescription>
          </DialogHeader>
          <dl className="space-y-3 rounded-md bg-accent/60 px-4 py-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">登录账号</dt>
              <dd className="mt-0.5 font-medium">{issued?.username}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">初始密码</dt>
              <dd className="mt-0.5 break-all font-mono text-base" data-testid="issued-password">{issued?.password}</dd>
            </div>
          </dl>
          <DialogFooter>
            <Button
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                if (!issued) return;
                navigator.clipboard.writeText(issued.password).then(() => toast.success("已复制初始密码"), () => toast.error("复制失败，请手动抄写"));
              }}
            >
              <Copy className="size-4" />复制密码
            </Button>
            <Button onClick={() => setIssued(null)}>我已记下</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirm} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.action === "reset" ? "重置" : confirm?.person.enabled ? "停用" : "启用"}对接人“{confirm?.person.name || confirm?.person.username}”{confirm?.action === "reset" ? "的密码" : ""}？
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.action === "reset"
                ? "原密码立即失效，该人员已有的登录会被退出。系统会生成新的一次性初始密码，请转交给本人。"
                : confirm?.person.enabled
                  ? "停用后将立即结束该人员的登录，并禁止其再次登录。已处理的邮件与台账会保留。"
                  : "启用后，该人员可以用原来的密码重新登录；如已忘记，请再为其重置密码。"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={act.isPending} onClick={(e) => { e.preventDefault(); if (confirm) act.mutate(confirm); }}>{act.isPending ? "处理中…" : "确认"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
