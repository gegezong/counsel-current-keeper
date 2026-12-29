import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/evidence/$mailId/$attachmentId")({
  server: { handlers: { GET: async ({ params, request }) => {
    const { currentStaff } = await import("@/lib/staff-session.server");
    const staff = await currentStaff();
    if (!staff || staff.mustChangePassword) return new Response("请先登录并完成密码修改", { status: 401 });
    if (!/^[0-9a-f-]{36}$/i.test(params.mailId)) return new Response("未找到文件", { status: 404 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { evidenceFiles, EVIDENCE_BUCKET, canPreview } = await import("@/lib/mail-evidence");
    const { data, error } = await supabaseAdmin.from("mails").select("attachments").eq("id", params.mailId).maybeSingle();
    if (error) return new Response("读取文件信息失败", { status: 500 });
    const file = evidenceFiles(data?.attachments).find((f) => f.id === params.attachmentId);
    if (!file?.storagePath) return new Response("文件尚未保存", { status: 404 });
    const result = await supabaseAdmin.storage.from(EVIDENCE_BUCKET).download(file.storagePath);
    if (result.error || !result.data) return new Response("读取文件失败", { status: 502 });
    const preview = new URL(request.url).searchParams.get("preview") === "1" && canPreview(file);
    return new Response(result.data, { headers: {
      "Content-Type": preview ? file.contentType : "application/octet-stream",
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } } },
});
