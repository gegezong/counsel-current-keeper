import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { SignInButton } from "@lovable.dev/lovable-auth-js";
import { useState } from "react";
import { ArrowRight, FileSpreadsheet, MailCheck, ShieldCheck } from "lucide-react";
import { lovable } from "@/integrations/lovable-client";
import { Button } from "@/components/ui/button";
import { Seal } from "@/components/Seal";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { error?: string; error_description?: string } => {
    const error = s["error"];
    const description = s["error_description"];
    return {
      ...(typeof error === "string" ? { error } : {}),
      ...(typeof description === "string" ? { error_description: description } : {}),
    };
  },
  beforeLoad: ({ context }) => {
    if (context.session) throw redirect({ to: "/inbox" });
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
  const search = Route.useSearch();
  const [error, setError] = useState<string | null>(null);
  const failed = search.error
    ? search.error === "access_denied"
      ? "该账号没有访问权限，请联系管理员邀请。"
      : (search.error_description ?? "登录未完成，请重试。")
    : null;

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
          <div className="mt-10 flex flex-col items-start gap-3">
            <SignInButton
              client={lovable.auth}
              callbackURL="/inbox"
              errorCallbackURL="/"
              locale="zh-CN"
              onSignedIn={() => {
                void router.invalidate();
              }}
              onError={(e) => setError(e instanceof Error ? e.message : "登录失败，请重试")}
            >
              <Button size="lg" className="h-12 gap-2 px-7 text-base">
                登录进入工作台
                <ArrowRight className="size-4" />
              </Button>
            </SignInButton>
            {(error ?? failed) && (
              <p role="alert" className="text-sm text-destructive">
                {error ?? failed}
              </p>
            )}
            <p className="text-xs text-muted-foreground">仅限受邀的法务对接人员登录。</p>
          </div>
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
