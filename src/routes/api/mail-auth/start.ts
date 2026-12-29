import { createFileRoute } from "@tanstack/react-router";

// Self-hosted only: sends a signed-in liaison to Microsoft to authorise the liaison mailbox.
export const Route = createFileRoute("/api/mail-auth/start")({
  server: { handlers: { GET: async () => {
    const { currentStaff } = await import("@/lib/staff-session.server");
    const staff = await currentStaff();
    if (!staff || staff.mustChangePassword) return new Response("请先登录", { status: 401 });
    const { dataDir } = await import("@/lib/db.server");
    const { authorizeUrl, microsoftApp } = await import("@/lib/ms-auth.server");
    const app = dataDir() ? microsoftApp() : null;
    if (!app) return new Response("尚未填写微软应用信息，请先在服务器的配置文件中填写 MS_CLIENT_ID、MS_CLIENT_SECRET 和 APP_BASE_URL。", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    const state = crypto.randomUUID();
    const secure = app.redirectUri.startsWith("https://") ? "; Secure" : "";
    return new Response(null, { status: 302, headers: {
      Location: authorizeUrl(app, state),
      "Set-Cookie": `legal-desk-mail-state=${state}; Path=/api/mail-auth; Max-Age=600; HttpOnly; SameSite=Lax${secure}`,
      "Cache-Control": "no-store",
    } });
  } } },
});
