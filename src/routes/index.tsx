import { createFileRoute, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowRight, FileSpreadsheet, MailCheck, ShieldCheck } from "lucide-react";
import { signIn } from "@/lib/auth.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Seal } from "@/components/Seal";

export const Route = createFileRoute("/")({
  beforeLoad: ({ context }) => {
    if (context.staff) throw redirect({ to: context.staff.mustChangePassword ? "/change-password" : "/inbox" });
  },
  head: () => ({
    meta: [
      { title: "法务对接台 · 公司与法律顾问的统一出口" },
      { name: "description", content: "员工照常发邮件，系统自动生成转发草稿、隐去律师联系方式并记录沟通台账，对接人一键确认即可。" },
      { property: "og:title", content: "法务对接台 · 公司与法律顾问的统一出口" },
      { property: "og:description", content: "自动转发、自动脱敏、自动记台账，对接人一键确认即可。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

const steps = [
  { icon: MailCheck, title: "自动识别来信", text: "员工照常把邮件发到统一邮箱，系统自动识别并生成给律师的转发草稿。" },
  { icon: ShieldCheck, title: "回信自动脱敏", text: "律师回信转给员工前，自动删除律师姓名、邮箱、电话等联系方式。" },
  { icon: FileSpreadsheet, title: "台账自动记录", text: "时间、人员、文件、内容逐条入账，随时导出 Excel。" },
];

function Landing() {
  const router = useRouter();
  const navigate = useNavigate();
  const submit = useServerFn(signIn);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const login = useMutation({
    mutationFn: () => submit({ data: { username, password } }),
    onSuccess: async (result) => {
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      await router.invalidate();
      await navigate({ to: "/inbox" });
    },
    onError: () => setError("登录失败，请稍后重试。"),
  });

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-[1.1fr_1fr]">
        <section>
          <div className="flex items-center gap-3">
            <Seal className="size-11 text-2xl" />
            <span className="font-serif text-xl font-semibold tracking-wide">法务对接台</span>
          </div>
          <h1 className="mt-10 font-serif text-4xl font-semibold leading-tight text-foreground sm:text-5xl">
            统一出口，
            <br />
            不再手工转发与记账
          </h1>
          <p className="mt-6 max-w-lg text-base leading-8 text-muted-foreground">
            公司与法律顾问之间的每一封往来邮件，都由系统自动整理成待发草稿并记入台账。对接人只需看一眼，点一下“确认发送”。
          </p>
          <form
            className="mt-10 max-w-sm space-y-4 rounded-lg border bg-card p-6 shadow-paper"
            onSubmit={(e) => {
              e.preventDefault();
              login.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="login-username">登录账号</Label>
              <Input
                id="login-username"
                autoComplete="username"
                autoCapitalize="none"
                required
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="login-password">密码</Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={200}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" size="lg" className="h-11 w-full gap-2 text-base" disabled={login.isPending}>
              {login.isPending ? "登录中…" : "登录进入工作台"}
              <ArrowRight className="size-4" />
            </Button>
            <p className="text-xs leading-5 text-muted-foreground">仅限法务对接人员登录。忘记密码请联系其他对接人重置。</p>
          </form>
        </section>
        <section className="space-y-4">
          {steps.map((s, i) => (
            <div key={s.title} className="flex gap-4 rounded-lg border bg-card p-5 shadow-paper">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                <s.icon className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-widest text-seal">0{i + 1}</p>
                <h2 className="mt-1 font-serif text-lg font-semibold">{s.title}</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{s.text}</p>
              </div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
