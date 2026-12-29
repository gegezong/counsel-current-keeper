import { createServerFn } from "@tanstack/react-start";
import { requireStaffSession } from "./staff-auth";

/** Whether this install runs on the company's own server (local database and files). */
export const getDeployment = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .handler(async () => {
    const { dataDir } = await import("./db.server");
    return { standalone: dataDir() !== null };
  });

export const importBackup = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("请选择备份文件");
    const file = d.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("请选择备份文件");
    return { file };
  })
  .handler(async ({ data, context }) => {
    const { dataDir } = await import("./db.server");
    const empty = { ok: false, cases: 0, mails: 0, files: 0 };
    if (!dataDir()) return { ...empty, error: "只有部署在公司服务器上的版本可以导入备份。" };
    const { restoreBackup } = await import("./backup.server");
    const { unzipSync } = await import("fflate");
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(new Uint8Array(await data.file.arrayBuffer()));
    } catch {
      return { ...empty, error: "无法读取这个文件，请选择从“下载全部数据备份”得到的 ZIP 文件。" };
    }
    return restoreBackup(context.supabase, entries);
  });
