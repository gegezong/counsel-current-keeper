// Full backup of the desk's records and stored files, and the matching import for a fresh self-hosted install.
// Staff accounts are left out on purpose: a new install creates its own administrator.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { EVIDENCE_BUCKET, evidenceFiles } from "./mail-evidence";

type Row = Record<string, unknown>;
interface LooseResult {
  data: Row[] | null;
  error: { message: string } | null;
  count?: number | null;
}
interface LooseQuery extends PromiseLike<LooseResult> {
  select(columns: string, options?: { count: "exact"; head: true }): LooseQuery;
  order(column: string, options: { ascending: boolean }): LooseQuery;
  range(from: number, to: number): LooseQuery;
  insert(rows: Row[]): LooseQuery;
  update(values: Row): LooseQuery;
  delete(): LooseQuery;
  eq(column: string, value: unknown): LooseQuery;
  neq(column: string, value: unknown): LooseQuery;
}
type Db = SupabaseClient<Database>;
const loose = (db: Db) => db as unknown as { from(table: string): LooseQuery };

// Parents before children, so an import never points at a missing record.
export const BACKUP_TABLES = ["lawyers", "cases", "case_remark_images", "mails"] as const;
const PAGE = 100;

export interface BackupEntry {
  name: string;
  bytes: Uint8Array;
}

function storedPaths(table: string, rows: Row[]): string[] {
  if (table === "case_remark_images") return rows.map((r) => String(r["storage_path"] ?? "")).filter(Boolean);
  if (table === "mails") return rows.flatMap((r) => evidenceFiles(r["attachments"]).map((f) => f.storagePath).filter(Boolean));
  return [];
}

/** Yields the backup one small piece at a time, so a large archive never sits in memory at once. */
export async function* backupEntries(db: Db): AsyncGenerator<BackupEntry> {
  const encoder = new TextEncoder();
  const json = (name: string, value: unknown): BackupEntry => ({ name, bytes: encoder.encode(JSON.stringify(value)) });
  const settings = await loose(db).from("app_settings").select("internal_domains, sync_cursor").eq("id", 1);
  if (settings.error) throw new Error(settings.error.message);
  yield json("data/0000-app_settings.json", { table: "app_settings", rows: settings.data ?? [] });

  let part = 0;
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const table of BACKUP_TABLES) {
    for (let from = 0; ; ) {
      const { data, error } = await loose(db).from(table).select("*").order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      if (rows.length === 0) break;
      part += 1;
      yield json(`data/${String(part).padStart(4, "0")}-${table}.json`, { table, rows });
      for (const path of storedPaths(table, rows)) {
        if (seen.has(path)) continue;
        seen.add(path);
        const file = await db.storage.from(EVIDENCE_BUCKET).download(path);
        if (file.error || !file.data) { missing.push(path); continue; }
        yield { name: `files/${path}`, bytes: new Uint8Array(await file.data.arrayBuffer()) };
      }
      from += rows.length;
    }
  }
  yield json("backup-info.json", { version: 1, exportedAt: new Date().toISOString(), files: seen.size - missing.length, missingFiles: missing });
}

export interface RestoreResult {
  ok: boolean;
  error: string | null;
  cases: number;
  mails: number;
  files: number;
}

/** Loads a backup into an install that has no lawyers, matters or mails yet. */
export async function restoreBackup(db: Db, entries: Record<string, Uint8Array>): Promise<RestoreResult> {
  const fail = (error: string): RestoreResult => ({ ok: false, error, cases: 0, mails: 0, files: 0 });
  for (const table of ["lawyers", "cases", "mails"]) {
    const { count, error } = await loose(db).from(table).select("id", { count: "exact", head: true });
    if (error) return fail("读取现有数据失败");
    if ((count ?? 0) > 0) return fail("系统里已经有数据，备份只能导入到全新的系统。");
  }
  const names = Object.keys(entries).sort();
  const dataNames = names.filter((n) => /^data\/\d{4}-[a-z_]+\.json$/.test(n));
  if (dataNames.length === 0) return fail("这不是法务对接台的备份文件。");
  const counts: Record<string, number> = {};
  const decoder = new TextDecoder();
  try {
    for (const name of dataNames) {
      const parsed = JSON.parse(decoder.decode(entries[name])) as { table?: unknown; rows?: unknown };
      const table = String(parsed.table);
      const rows = Array.isArray(parsed.rows) ? (parsed.rows as Row[]) : [];
      if (rows.length === 0) continue;
      if (table === "app_settings") {
        const first = rows[0] ?? {};
        const { error } = await loose(db).from("app_settings").update({ internal_domains: first["internal_domains"] ?? [], sync_cursor: first["sync_cursor"] }).eq("id", 1);
        if (error) throw new Error(error.message);
        continue;
      }
      if (!(BACKUP_TABLES as readonly string[]).includes(table)) throw new Error(`备份里有无法识别的内容：${table}`);
      const { error } = await loose(db).from(table).insert(rows);
      if (error) throw new Error(error.message);
      counts[table] = (counts[table] ?? 0) + rows.length;
    }
    let files = 0;
    for (const name of names) {
      if (!name.startsWith("files/") || name.endsWith("/")) continue;
      const bytes = entries[name];
      if (!bytes) continue;
      const { error } = await db.storage.from(EVIDENCE_BUCKET).upload(name.slice("files/".length), new Uint8Array(bytes), { upsert: true });
      if (error) throw new Error(error.message);
      files += 1;
    }
    return { ok: true, error: null, cases: counts["cases"] ?? 0, mails: counts["mails"] ?? 0, files };
  } catch (error) {
    console.error("Backup import failed", error);
    // Leave the install empty again so the import can simply be repeated.
    for (const table of [...BACKUP_TABLES].reverse()) await loose(db).from(table).delete().neq("id", "");
    return fail("导入失败，系统保持为空，请确认备份文件完整后重试。");
  }
}
