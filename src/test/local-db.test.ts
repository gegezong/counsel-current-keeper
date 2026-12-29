import { Blob as NodeBlob } from "node:buffer";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { createLocalClient } from "@/lib/local-db.server";
import { backupEntries, restoreBackup } from "@/lib/backup.server";
import { applyLedgerFilters, ledgerFiltersSchema } from "@/lib/ledger-filters";

const dirs: string[] = [];
function fresh() {
  const dir = mkdtempSync(join(tmpdir(), "legal-desk-"));
  dirs.push(dir);
  return createLocalClient(new DatabaseSync(":memory:"), dir);
}
// jsdom's Blob cannot be read back, so tests use Node's.
const blob = (text: string) => new NodeBlob([text]) as unknown as File;
afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

async function seed(db: ReturnType<typeof fresh>) {
  const lawyer = await db.from("lawyers").insert({ name: "王勇", emails: ["wang@law.test"], aliases: [], is_default: true }).select("id").single();
  const matter = await db.from("cases").insert({ subject: "框架合同咨询", requester_name: "楼莉霞", requester_email: "lou@highfashion.com.hk", consult_lawyer: "wang lvshi", consult_lawyer_id: lawyer.data!.id }).select("id, case_no").single();
  await db.from("mails").insert({ case_id: matter.data!.id, kind: "employee_request", source_message_id: "m1", from_email: "lou@highfashion.com.hk", from_name: "楼莉霞", received_at: "2026-12-25T09:17:00Z", subject: "框架合同咨询", forward_to: ["wang@law.test"] });
  return { lawyerId: lawyer.data!.id, caseId: matter.data!.id, caseNo: matter.data!.case_no };
}

describe("self-hosted SQLite data layer", () => {
  it("numbers matters FW-year-0001, 0002 and keeps lists and flags in their original shape", async () => {
    const db = fresh();
    const first = await seed(db);
    const second = await db.from("cases").insert({ subject: "第二件" }).select("case_no, status, category").single();
    const year = new Date().getUTCFullYear();
    expect(first.caseNo).toBe(`FW-${year}-0001`);
    expect(second.data).toEqual({ case_no: `FW-${year}-0002`, status: "待发律师", category: "其他" });
    const lawyers = await db.from("lawyers").select("name, emails, is_default").eq("is_default", true);
    expect(lawyers.data).toEqual([{ name: "王勇", emails: ["wang@law.test"], is_default: true }]);
  });

  it("returns a mail with its matter and the lawyer's current name", async () => {
    const db = fresh();
    await seed(db);
    const { data, count } = await db.from("mails").select("subject, forward_to, cases(case_no, consult_lawyer, consulting_lawyer:lawyers!consult_lawyer_id(name))", { count: "exact" }).order("received_at", { ascending: false }).range(0, 29);
    expect(count).toBe(1);
    expect(data?.[0]?.forward_to).toEqual(["wang@law.test"]);
    expect(data?.[0]?.cases).toMatchObject({ consult_lawyer: "wang lvshi", consulting_lawyer: { name: "王勇" } });
  });

  it("applies the ledger's date, direction and search filters", async () => {
    const db = fresh();
    await seed(db);
    const run = async (filters: Record<string, string>) => (await applyLedgerFilters(db.from("mails").select("id"), ledgerFiltersSchema.parse(filters))).data?.length;
    expect(await run({ year: "2026", month: "12", day: "25" })).toBe(1);
    expect(await run({ year: "2026", month: "12", day: "26" })).toBe(0);
    expect(await run({ direction: "lawyer_reply" })).toBe(0);
    expect(await run({ q: "框架" })).toBe(1);
    expect(await run({ q: "不存在" })).toBe(0);
  });

  it("claims a pending mail only once and reports a duplicate mail with the duplicate code", async () => {
    const db = fresh();
    await seed(db);
    const claim = () => db.from("mails").update({ forward_status: "sending" }).eq("source_message_id", "m1").eq("forward_status", "pending").select("id").maybeSingle();
    expect((await claim()).data).not.toBeNull();
    expect((await claim()).data).toBeNull();
    const again = await db.from("mails").insert({ kind: "employee_request", source_message_id: "m1", from_email: "a@b.c", received_at: "2026-12-25T09:17:00Z" });
    expect(again.error?.code).toBe("23505");
  });

  it("refuses the sixth sign-in attempt inside the window", async () => {
    const db = fresh();
    const results: unknown[] = [];
    for (let i = 0; i < 6; i += 1) results.push((await db.rpc("take_sign_in_attempt", { _key: "person:x", _limit: 5, _window: "15 minutes" })).data);
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it("stores files privately on disk and rejects paths that leave the folder", async () => {
    const db = fresh();
    const bucket = db.storage.from("mail-evidence");
    expect((await bucket.upload("a/b/c", blob("证据"))).error).toBeNull();
    expect(await (await bucket.download("a/b/c")).data?.text()).toBe("证据");
    expect((await bucket.upload("../outside", blob("x"))).error).not.toBeNull();
    await bucket.remove(["a/b/c"]);
    expect((await bucket.download("a/b/c")).data).toBeNull();
  });

  it("moves every record and file into a fresh install through a backup, and refuses a non-empty one", async () => {
    const source = fresh();
    const ids = await seed(source);
    await source.storage.from("mail-evidence").upload("f/g/h", blob("附件"));
    await source.from("mails").update({ attachments: [{ id: "att", name: "合同.pdf", size: 6, isInline: false, contentType: "application/pdf", storagePath: "f/g/h", sha256: "", error: "" }] }).eq("source_message_id", "m1");
    await source.from("app_settings").update({ internal_domains: ["highfashion.com.hk"] }).eq("id", 1);
    const entries: Record<string, Uint8Array> = {};
    for await (const entry of backupEntries(source)) entries[entry.name] = entry.bytes;

    const target = fresh();
    const result = await restoreBackup(target, entries);
    expect(result).toEqual({ ok: true, error: null, cases: 1, mails: 1, files: 1 });
    const matter = await target.from("cases").select("id, case_no, consulting_lawyer:lawyers!consult_lawyer_id(name)").single();
    expect(matter.data).toEqual({ id: ids.caseId, case_no: ids.caseNo, consulting_lawyer: { name: "王勇" } });
    expect((await target.from("app_settings").select("internal_domains").eq("id", 1).single()).data?.internal_domains).toEqual(["highfashion.com.hk"]);
    expect(await (await target.storage.from("mail-evidence").download("f/g/h")).data?.text()).toBe("附件");
    // The next matter continues the numbering instead of reusing 0001.
    expect((await target.from("cases").insert({ subject: "新" }).select("case_no").single()).data?.case_no).toMatch(/-0002$/);
    expect((await restoreBackup(target, entries)).ok).toBe(false);
  });
});
