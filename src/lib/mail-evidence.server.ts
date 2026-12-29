import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { downloadOriginalAttachment, listAttachments } from "./outlook.server";
import { EVIDENCE_BUCKET, evidenceFiles, type EvidenceFile } from "./mail-evidence";

async function digest(bytes: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function archiveAttachments(db: SupabaseClient<Database>, messageId: string, previous: unknown = []) {
  const old = evidenceFiles(previous);
  const list = await listAttachments(messageId); // Graph hasAttachments is false for inline-only images.
  const folder = await digest(new TextEncoder().encode(messageId).buffer);
  const files: EvidenceFile[] = [];
  for (const a of list) {
    const saved = old.find((f) => f.id === a.id && f.storagePath);
    if (saved) { files.push(saved); continue; }
    const file = { id: a.id, name: a.name, size: a.size, isInline: a.isInline, contentType: a.contentType, storagePath: "", sha256: "", error: "" };
    try {
      if (a.type.includes("referenceAttachment")) throw new Error("云端链接附件请从原邮箱另行保存");
      if (a.size > 25 * 1024 * 1024) throw new Error("附件超过 25MB，请从原邮箱另行保存");
      const blob = await downloadOriginalAttachment(messageId, a.id);
      file.sha256 = await digest(await blob.arrayBuffer());
      const path = `${folder}/${await digest(new TextEncoder().encode(a.id).buffer)}/${file.sha256}`;
      const { error } = await db.storage.from(EVIDENCE_BUCKET).upload(path, blob, { contentType: a.contentType, upsert: true });
      if (error) throw error;
      file.storagePath = path;
      file.size = blob.size;
    } catch (error) {
      console.error("Attachment archive failed", error);
      file.error = error instanceof Error ? error.message : "保存失败，请重试";
    }
    files.push(file);
  }
  // Never discard already archived evidence when the original attachment was removed.
  return [...files, ...old.filter((f) => f.storagePath && !files.some((a) => a.id === f.id))];
}
