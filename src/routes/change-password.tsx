import { createFileRoute, Link, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { changePassword } from "@/lib/auth.functions";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/staff-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Seal } from "@/components/Seal";

export const Route = createFileRoute("/change-password")({
  beforeLoad: ({ context }) => {
    if (!context.staff) throw redirect({ to: "/" });
    return { staff: context.staff };
  },
  head: () => ({
    meta: [
      { title: "修改密码 · 法务对接台" },
      { name: "description", content: "修改法务对接台的登录密码。" },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "修改密码 · 法务对接台" },
      { property: "og:description", content: "修改法务对接台的登录密码。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChangePasswordPage,
});

function ChangePasswordPage() {
  const router = useRouter();
  const navigate = useNavigate();
  const { staff } = Route.useRouteContext();
  const submit = useServerFn(changePassword);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => submit({ data: { current, next } }),
    onSuccess: async (result) => {
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("密码已修改");
      await router.invalidate();
      await navigate({ to: "/inbox" });
    },
    onError: () => setError("修改失败，请稍后重试。"),
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md rounded-lg border bg-card p-8 shadow-paper">
        <div className="flex items-center gap-3">
          <Seal className="size-9 text-xl" />
          <h1 className="font-serif text-2xl font-semibold">修改密码</h1>
        </div>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          {staff.mustChangePassword
            ? "您正在使用一次性的初始密码，请先换成自己的密码再继续使用。"
            : `当前账号：${staff.username}。修改后，其他设备上的登录会自动退出。`}
        </p>
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const problem = passwordProblem(next);
            if (problem) return setError(problem);
            if (next !== repeat) return setError("两次输入的新密码不一致");
            setError(null);
            save.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="pw-current">{staff.mustChangePassword ? "初始密码" : "当前密码"}</Label>
            <Input id="pw-current" type="password" autoComplete="current-password" required maxLength={200} value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pw-next">新密码（至少 {MIN_PASSWORD_LENGTH} 位）</Label>
            <Input id="pw-next" type="password" autoComplete="new-password" required maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pw-repeat">再输入一次新密码</Label>
            <Input id="pw-repeat" type="password" autoComplete="new-password" required maxLength={200} value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex items-center justify-between gap-3 pt-2">
            {staff.mustChangePassword ? <span /> : <Link to="/inbox" className="text-sm text-muted-foreground underline">返回工作台</Link>}
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "保存中…" : "保存新密码"}
            </Button>
          </div>
        </form>
      </div>
    </main>
  );
}
