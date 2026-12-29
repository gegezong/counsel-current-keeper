import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaffSession } from "./staff-auth";
import { EVIDENCE_BUCKET } from "./mail-evidence";
import { matchesImageType, remarkImageProblem } from "./remark-images";

export const getRemarkImages = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ caseId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.from("case_remark_images").select("id, name, size, created_at").eq("case_id", data.caseId).order("created_at");
    if (result.error) throw new Error("读取备注图片失败");
    return result.data;
  });

export const uploadRemarkImage = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("请选择图片");
    const caseId = z.string().uuid().parse(d.get("caseId"));
    const file = d.get("file");
    if (!(file instanceof File)) throw new Error("请选择图片");
    const problem = remarkImageProblem(file.size, file.type);
    if (problem) throw new Error(problem);
    return { caseId, file };
  })
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const c = await db.from("cases").select("id").eq("id", data.caseId).maybeSingle();
    if (c.error || !c.data) throw new Error("未找到事项");
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    if (!matchesImageType(bytes, data.file.type)) throw new Error("图片内容与格式不符，请选择有效图片");
    const id = crypto.randomUUID();
    const path = `remarks/${data.caseId}/${id}`;
    const uploaded = await db.storage.from(EVIDENCE_BUCKET).upload(path, data.file, { contentType: data.file.type });
    if (uploaded.error) throw new Error("上传图片失败，请重试");
    const saved = await db.from("case_remark_images").insert({ id, case_id: data.caseId, name: data.file.name.slice(0, 255), size: data.file.size, content_type: data.file.type, storage_path: path, created_by: context.userId });
    if (saved.error) {
      await db.storage.from(EVIDENCE_BUCKET).remove([path]);
      throw new Error("保存图片记录失败，请重试");
    }
    return { id };
  });

export const removeRemarkImage = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid(), caseId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const row = await db.from("case_remark_images").select("storage_path").eq("id", data.id).eq("case_id", data.caseId).maybeSingle();
    if (row.error || !row.data) throw new Error("未找到图片");
    const removed = await db.storage.from(EVIDENCE_BUCKET).remove([row.data.storage_path]);
    if (removed.error) throw new Error("删除图片失败，请重试");
    const result = await db.from("case_remark_images").delete().eq("id", data.id).eq("case_id", data.caseId);
    if (result.error) throw new Error("删除图片记录失败，请重试");
    return { ok: true };
  });