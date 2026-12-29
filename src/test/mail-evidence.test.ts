import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { canPreview, evidenceFiles, mailAddresses } from "@/lib/mail-evidence";
vi.mock("@/lib/outlook.server", () => ({
  listAttachments: vi.fn(async () => [{ id: "inline", name: "photo.png", size: 3, isInline: true, contentType: "image/png", type: "#microsoft.graph.fileAttachment" }]),
  downloadOriginalAttachment: vi.fn(async () => new NodeBlob(["abc"]) as unknown as Blob),
}));
import { archiveAttachments } from "@/lib/mail-evidence.server";
import { downloadOriginalAttachment } from "@/lib/outlook.server";

describe("邮件证据", () => {
  it("保留发件邮箱和姓名，不把名单变动当作原始邮件", () => {
    expect(mailAddresses([{ emailAddress: { name: "员工甲", address: "a@highfashion.com.hk" } }])).toEqual([{ name: "员工甲", address: "a@highfashion.com.hk" }]);
  });
  it("内嵌图片也保存原文件及 SHA-256，不只保留文件名", async () => {
    const upload = vi.fn(async () => ({ error: null }));
    const db = { storage: { from: () => ({ upload }) } } as unknown as SupabaseClient<Database>;
    const files = await archiveAttachments(db, "message");
    expect(upload).toHaveBeenCalledOnce();
    expect(files[0]?.isInline).toBe(true);
    expect(files[0]?.storagePath).not.toBe("");
    expect(files[0]?.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("保存失败必须可见，不能标成已留存", async () => {
    vi.mocked(downloadOriginalAttachment).mockRejectedValueOnce(new Error("文件已删除"));
    const db = {} as SupabaseClient<Database>;
    const files = await archiveAttachments(db, "message");
    expect(files[0]?.storagePath).toBe("");
    expect(files[0]?.error).toBe("文件已删除");
  });
  it("原邮箱删除附件后，已保存证据仍保留", async () => {
    const upload = vi.fn(async () => ({ error: null }));
    const db = { storage: { from: () => ({ upload }) } } as unknown as SupabaseClient<Database>;
    const files = await archiveAttachments(db, "message", [{ id: "deleted", name: "old.pdf", storagePath: "saved/path", sha256: "oldhash" }]);
    expect(files.find((f) => f.id === "deleted")?.storagePath).toBe("saved/path");
  });
  it("仅安全图片格式可内嵌预览，HTML和SVG只能下载", () => {
    const [file] = evidenceFiles([{ name: "contact.svg", contentType: "image/svg+xml" }]);
    expect(file && canPreview(file)).toBe(false);
  });
});
