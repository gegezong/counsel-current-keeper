import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/remark-images/$imageId")({
  server: { handlers: { GET: async ({ params, request }) => {
    const { currentStaff } = await import("@/lib/staff-session.server");
    const staff = await currentStaff();
    if (!staff || staff.mustChangePassword) return new Response("请先登录", { status: 401 });
    if (!/^[0-9a-f-]{36}$/i.test(params.imageId)) return new Response("未找到图片", { status: 404 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { EVIDENCE_BUCKET } = await import("@/lib/mail-evidence");
    const row = await supabaseAdmin.from("case_remark_images").select("name, content_type, storage_path").eq("id", params.imageId).maybeSingle();
    if (row.error) return new Response("读取图片失败", { status: 500 });
    if (!row.data) return new Response("未找到图片", { status: 404 });
    const file = await supabaseAdmin.storage.from(EVIDENCE_BUCKET).download(row.data.storage_path);
    if (file.error || !file.data) return new Response("读取图片失败", { status: 502 });
    const download = new URL(request.url).searchParams.get("download") === "1";
    return new Response(file.data, { headers: {
      "Content-Type": download ? "application/octet-stream" : row.data.content_type,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(row.data.name)}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } } },
});