import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookText, Inbox, KeyRound, LogOut, Settings } from "lucide-react";
import { signOut } from "@/lib/auth.functions";
import { Seal } from "@/components/Seal";

// The guard only protects the pages; every server function checks the session itself.
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ context }) => {
    if (!context.staff) throw redirect({ to: "/" });
    if (context.staff.mustChangePassword) throw redirect({ to: "/change-password" });
    return { staff: context.staff };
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
  const navigate = useNavigate();
  const { staff } = Route.useRouteContext();
  const label = staff.name || staff.username;
  const leave = useServerFn(signOut);
  const logout = useMutation({
    mutationFn: () => leave(),
    onSuccess: async () => {
      await router.invalidate();
      await navigate({ to: "/" });
    },
  });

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
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-sm">
              {label.slice(0, 1)}
            </span>
            <p className="min-w-0 truncate text-sm">{label}</p>
          </div>
          <div className="mt-3 flex gap-2 text-xs">
            <Link
              to="/change-password"
              className="flex items-center gap-1.5 rounded px-2 py-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <KeyRound className="size-3.5" />
              修改密码
            </Link>
            <button
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
              className="flex items-center gap-1.5 rounded px-2 py-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <LogOut className="size-3.5" />
              退出登录
            </button>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <Outlet />
        <div className="flex flex-wrap gap-4 border-t px-6 py-4 text-sm text-muted-foreground md:hidden">
          <Link to="/change-password" className="underline">
            修改密码
          </Link>
          <button disabled={logout.isPending} onClick={() => logout.mutate()} className="underline">
            退出登录（{label}）
          </button>
        </div>
      </div>
    </div>
  );
}
