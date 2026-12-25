import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { ManageAccountButton, SignOutButton } from "@lovable.dev/lovable-auth-js";
import { BookText, Inbox, LogOut, Settings, UserCog } from "lucide-react";
import { lovable } from "@/integrations/lovable-client";
import { Seal } from "@/components/Seal";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ context }) => {
    if (!context.session) throw redirect({ to: "/" });
  },
  component: Shell,
});

const nav = [
  { to: "/inbox", label: "待确认", icon: Inbox },
  { to: "/ledger", label: "沟通台账", icon: BookText },
  { to: "/settings", label: "系统设置", icon: Settings },
] as const;

function Shell() {
  const router = useRouter();
  const { data: session } = lovable.auth.useSession();
  const user = session?.user;
  const label = user?.name ?? user?.email ?? "已登录";

  return (
    <div className="min-h-screen bg-background md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="flex flex-col bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:h-screen">
        <div className="flex items-center gap-3 px-5 py-4 md:py-6">
          <Seal className="size-9 text-xl" />
          <div className="min-w-0">
            <p className="truncate font-serif text-lg font-semibold tracking-wide">法务对接台</p>
            <p className="truncate text-xs text-sidebar-foreground/60">律师沟通统一出口</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {nav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex shrink-0 items-center gap-3 rounded-md px-3 py-2.5 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-medium" }}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto hidden border-t border-sidebar-border p-4 md:block">
          <div className="flex items-center gap-3">
            {user?.image ? (
              <img src={user.image} alt="" className="size-8 rounded-full" />
            ) : (
              <span className="flex size-8 items-center justify-center rounded-full bg-sidebar-accent text-sm">
                {label.slice(0, 1)}
              </span>
            )}
            <p className="min-w-0 truncate text-sm">{label}</p>
          </div>
          <div className="mt-3 flex gap-2 text-xs">
            <ManageAccountButton client={lovable.auth} locale="zh-CN">
              <button className="flex items-center gap-1.5 rounded px-2 py-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                <UserCog className="size-3.5" />
                账号
              </button>
            </ManageAccountButton>
            <SignOutButton
              client={lovable.auth}
              callbackURL="/"
              onSignedOut={() => {
                void router.invalidate();
              }}
            >
              <button className="flex items-center gap-1.5 rounded px-2 py-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                <LogOut className="size-3.5" />
                退出登录
              </button>
            </SignOutButton>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <Outlet />
        <div className="border-t px-6 py-4 md:hidden">
          <SignOutButton
            client={lovable.auth}
            callbackURL="/"
            onSignedOut={() => {
              void router.invalidate();
            }}
          >
            <button className="text-sm text-muted-foreground underline">退出登录（{label}）</button>
          </SignOutButton>
        </div>
      </div>
    </div>
  );
}
