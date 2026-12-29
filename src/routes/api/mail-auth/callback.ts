import { createFileRoute } from "@tanstack/react-router";

const page = (message: string, status: number) =>
  new Response(`<!doctype html><meta charset="utf-8"><title>连接邮箱 · 法务对接台</title><body style="font-family:sans-serif;max-width:32rem;margin:4rem auto;line-height:1.7"><h1 style="font-size:1.25rem">${message}</h1><p><a href="/settings">返回系统设置</a></p></body>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": "legal-desk-mail-state=; Path=/api/mail-auth; Max-Age=0; HttpOnly; SameSite=Lax" },
  });

// Microsoft returns here after the mailbox owner agrees; only a signed-in liaison who started the flow can finish it.
export const Route = createFileRoute("/api/mail-auth/callback")({
  server: { handlers: { GET: async ({ request }) => {
    const { currentStaff } = await import("@/lib/staff-session.server");
    const staff = await currentStaff();
    if (!staff || staff.mustChangePassword) return new Response("请先登录", { status: 401 });
    const { dataDir } = await import("@/lib/db.server");
    const { connectMailbox, microsoftApp } = await import("@/lib/ms-auth.server");
    const app = dataDir() ? microsoftApp() : null;
    if (!app) return page("尚未填写微软应用信息。", 400);
    const url = new URL(request.url);
    const expected = /(?:^|;\s*)legal-desk-mail-state=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
    const state = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (!expected || !state || state !== expected) return page("这次授权已过期或不是从系统设置发起的，请回到系统设置重新连接。", 400);
    if (!code) return page("微软没有完成授权，邮箱未连接。请回到系统设置重试。", 400);
    try {
      await connectMailbox(app, code);
    } catch (error) {
      console.error("Mailbox connect failed", error);
      return page("连接邮箱失败，请检查微软应用编号、密钥和回调地址后重试。", 502);
    }
    return page("邮箱已连接。", 200);
  } } },
});
