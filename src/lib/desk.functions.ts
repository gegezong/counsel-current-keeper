import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaffSession } from "./staff-auth";
import { combineLawyers, composeEmployeeBody, findLawyerLeaks, textToHtml } from "./redact";
import { forwardWithNewBody, getMailboxAddress } from "./outlook.server";
import { recomputeCaseStatus, runSync } from "./sync.server";
import { evidenceFiles, mailAddresses } from "./mail-evidence";
import { applyLedgerFilters, ledgerFiltersSchema } from "./ledger-filters";
import { isLawyerNameUnchanged, lawyerIdForName, withCurrentLawyerName } from "./consulting-lawyer";

const MAIL_COLUMNS =
  "id, case_id, kind, from_name, from_email, received_at, subject, body_text, attachments, ai_summary, ai_note, forward_to, forward_subject, forward_body, forward_status, forward_error, forwarded_at, cases(id, case_no, subject, requester_name, requester_email, category, status, created_at, branch, department, consult_lawyer, remark, consulting_lawyer:lawyers!consult_lawyer_id(name))";

export interface AttachmentMeta {
  name: string;
  size: number;
}

function toAttachments(value: unknown): AttachmentMeta[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    if (v && typeof v === "object" && "name" in v && typeof v.name === "string") {
      const size = "size" in v && typeof v.size === "number" ? v.size : 0;
      return [{ name: v.name, size }];
    }
    return [];
  });
}

export const getQueue = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .handler(async ({ context }) => {
    const [lawyerCount, mails, settings, openCases] = await Promise.all([
      context.supabase.from("lawyers").select("id", { count: "exact", head: true }),
      context.supabase
        .from("mails")
        .select(MAIL_COLUMNS)
        .in("forward_status", ["pending", "sending"])
        .order("received_at", { ascending: true })
        .limit(100),
      context.supabase.from("app_settings").select("last_synced_at, last_sync_error").eq("id", 1).single(),
      context.supabase
        .from("cases")
        .select("id, case_no, subject, requester_name")
        .neq("status", "已忽略")
        .order("last_activity_at", { ascending: false })
        .limit(50),
    ]);
    if (mails.error) throw new Error(mails.error.message);
    return {
      mails: (mails.data ?? []).map((m) => ({ ...m, cases: m.cases ? withCurrentLawyerName(m.cases) : null, attachments: toAttachments(m.attachments) })),
      configured: (lawyerCount.count ?? 0) > 0,
      lastSyncedAt: settings.data?.last_synced_at ?? null,
      lastSyncError: settings.data?.last_sync_error ?? null,
      openCases: openCases.data ?? [],
    };
  });

const PAGE_SIZE = 30;

export const getLedger = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .inputValidator((d) => ledgerFiltersSchema.and(z.object({ page: z.number().int().min(1).default(1) })).parse(d))
  .handler(async ({ data, context }) => {
    const query = applyLedgerFilters(context.supabase
      .from("mails")
      .select(MAIL_COLUMNS, { count: "exact" })
      .order("received_at", { ascending: false })
      .order("id", { ascending: false })
      .range((data.page - 1) * PAGE_SIZE, data.page * PAGE_SIZE - 1), data);
    const { data: rows, count, error } = await query;
    if (error) throw new Error(error.message);
    return {
      rows: (rows ?? []).map((m) => ({ ...m, cases: m.cases ? withCurrentLawyerName(m.cases) : null, attachments: toAttachments(m.attachments) })),
      total: count ?? 0,
      pageSize: PAGE_SIZE,
    };
  });

export const exportLedger = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .inputValidator((d) => ledgerFiltersSchema.parse(d))
  .handler(async ({ data, context }) => {
    const all: Array<{
      case_no: string;
      branch: string;
      department: string;
      consult_date: string | null;
      consult_lawyer: string;
      remark: string;
      direction: string;
      received_at: string;
      requester: string;
      requester_email: string;
      from: string;
      to: string;
      subject: string;
      summary: string;
      files: string;
      category: string;
      status: string;
      forwarded_at: string | null;
    }> = [];
    const size = 500;
    for (let from = 0; from < 20000;) {
      const { data: rows, error } = await applyLedgerFilters(context.supabase
        .from("mails")
        .select(MAIL_COLUMNS)
        .order("received_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + size - 1), data);
      if (error) throw new Error(error.message);
      const list = rows ?? [];
      for (const m of list) {
        const isLawyer = m.kind === "lawyer_reply";
        all.push({
          case_no: m.cases?.case_no ?? "",
          branch: m.cases?.branch ?? "",
          department: m.cases?.department ?? "",
          consult_date: m.cases?.created_at ?? null,
          consult_lawyer: m.cases ? withCurrentLawyerName(m.cases).consult_lawyer : "",
          remark: m.cases?.remark ?? "",
          direction: isLawyer ? "律师 → 员工" : "员工 → 律师",
          received_at: m.received_at,
          requester: m.cases?.requester_name ?? "",
          requester_email: m.cases?.requester_email ?? "",
          from: isLawyer ? "法律顾问" : `${m.from_name} <${m.from_email}>`,
          to: isLawyer ? m.forward_to.join("; ") : "法律顾问",
          subject: m.cases?.subject ?? m.subject,
          summary: m.ai_summary,
          files: toAttachments(m.attachments).map((a) => a.name).join("; "),
          category: m.cases?.category ?? "",
          status: m.forward_status === "sent" ? "已转发" : m.forward_status === "skipped" ? "已忽略" : "待确认",
          forwarded_at: m.forwarded_at,
        });
      }
      if (list.length === 0) break;
      from += list.length;
    }
    return all;
  });

export const getCase = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const [c, mails] = await Promise.all([
      context.supabase.from("cases").select("*, consulting_lawyer:lawyers!consult_lawyer_id(name)").eq("id", data.id).maybeSingle(),
      context.supabase.from("mails").select(`${MAIL_COLUMNS}, original_to, original_cc, evidence_checked_at`).eq("case_id", data.id).order("received_at", { ascending: true }),
    ]);
    if (c.error) throw new Error(c.error.message);
    if (mails.error) throw new Error(mails.error.message);
    return {
      case: c.data ? withCurrentLawyerName(c.data) : null,
      mails: (mails.data ?? []).map((m) => ({ ...m, cases: m.cases ? withCurrentLawyerName(m.cases) : null, attachments: evidenceFiles(m.attachments), originalTo: mailAddresses(m.original_to), originalCc: mailAddresses(m.original_cc) })),
    };
  });

export const closeCase = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid(), closed: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("cases")
      .update({ status: data.closed ? "已办结" : "已回复员工" })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    if (!data.closed) await recomputeCaseStatus(context.supabase, data.id);
    return { ok: true };
  });

export const updateCaseInfo = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        branch: z.string().trim().max(50),
        department: z.string().trim().max(50),
        consult_lawyer: z.string().trim().max(50),
        remark: z.string().trim().max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { id, consult_lawyer, ...fields } = data;
    const { data: current, error: readError } = await context.supabase.from("cases")
      .select("consult_lawyer, consulting_lawyer:lawyers!consult_lawyer_id(name)").eq("id", id).maybeSingle();
    if (readError || !current) throw new Error(readError?.message ?? "找不到这个事项");
    let lawyerFields: { consult_lawyer?: string; consult_lawyer_id?: string | null } = {};
    if (!isLawyerNameUnchanged(current, consult_lawyer)) {
      const { data: lawyers, error: lookupError } = await context.supabase.from("lawyers").select("id, name").eq("name", consult_lawyer);
      if (lookupError) throw new Error(lookupError.message);
      lawyerFields = { consult_lawyer, consult_lawyer_id: lawyerIdForName(lawyers ?? [], consult_lawyer) };
    }
    const { error } = await context.supabase.from("cases").update({ ...fields, ...lawyerFields }).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .handler(async ({ context }) => {
    const [settings, lawyers] = await Promise.all([
      context.supabase.from("app_settings").select("internal_domains, last_synced_at, last_sync_error").eq("id", 1).single(),
      context.supabase
        .from("lawyers")
        .select("id, name, firm, emails, phone, aliases, is_default")
        .order("created_at", { ascending: true }),
    ]);
    if (settings.error) throw new Error(settings.error.message);
    if (lawyers.error) throw new Error(lawyers.error.message);
    return { ...settings.data, lawyers: lawyers.data ?? [] };
  });

const listOf = (item: z.ZodString) => z.array(item).max(20);

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) =>
    z
      .object({
        internal_domains: listOf(
          z
            .string()
            .trim()
            .toLowerCase()
            .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/)
            .max(100),
        ),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("app_settings")
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const saveLawyer = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(1).max(50),
        firm: z.string().trim().max(80),
        emails: listOf(z.string().trim().toLowerCase().email().max(255)).min(1),
        phone: z.string().trim().max(40),
        aliases: listOf(z.string().trim().min(2).max(60)),
        is_default: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { id, ...fields } = data;
    const { count } = await db.from("lawyers").select("id", { count: "exact", head: true });
    // The first lawyer is always the default recipient.
    const makeDefault = fields.is_default || (count ?? 0) === 0;
    const saved = id
      ? await db.from("lawyers").update({ ...fields, is_default: makeDefault }).eq("id", id).select("id").maybeSingle()
      : await db.from("lawyers").insert({ ...fields, is_default: makeDefault }).select("id").maybeSingle();
    if (saved.error || !saved.data) throw new Error(saved.error?.message ?? "找不到这位律师");
    if (makeDefault) await db.from("lawyers").update({ is_default: false }).neq("id", saved.data.id).eq("is_default", true);
    return { ok: true };
  });

export const deleteLawyer = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("lawyers").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const syncMailbox = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .handler(async ({ context }) => {
    return runSync(context.supabase);
  });

/** Which mailbox the app is connected to, and how: the install's own Microsoft app when self-hosted, the Outlook connection otherwise. */
export const getMailbox = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .handler(async () => {
    const { dataDir } = await import("./db.server");
    if (dataDir()) {
      const { connectedAccount, microsoftApp, redirectUri } = await import("./ms-auth.server");
      const base = { direct: true, configured: microsoftApp() !== null, redirectUri: redirectUri() };
      const stored = await connectedAccount();
      if (!base.configured || !stored.connected) return { ...base, connected: false, address: null };
      try {
        return { ...base, connected: true, address: (await getMailboxAddress()) ?? stored.account };
      } catch (error) {
        console.error("Mailbox check failed", error);
        return { ...base, connected: false, address: stored.account };
      }
    }
    const base = { direct: false, configured: true, redirectUri: "" };
    try {
      return { ...base, connected: true, address: await getMailboxAddress() };
    } catch (error) {
      console.error("Mailbox check failed", error);
      return { ...base, connected: false, address: null };
    }
  });

/** Self-hosted only: forgets the stored Microsoft authorisation so another mailbox can be connected. */
export const disconnectMailbox = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .handler(async () => {
    const { dataDir } = await import("./db.server");
    if (!dataDir()) return { ok: false };
    await (await import("./ms-auth.server")).disconnectMailbox();
    return { ok: true };
  });

export const assignCase = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ mailId: z.string().uuid(), caseId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const [mail, c] = await Promise.all([
      context.supabase.from("mails").select("id, kind, case_id, forward_body, forward_status").eq("id", data.mailId).single(),
      context.supabase.from("cases").select("id, case_no, subject, requester_name, requester_email").eq("id", data.caseId).single(),
    ]);
    if (mail.error || c.error || !mail.data || !c.data) return { ok: false, error: "找不到这封邮件或事项" };
    if (mail.data.case_id || mail.data.forward_status !== "pending" || mail.data.kind !== "lawyer_reply") {
      return { ok: false, error: "这封邮件已经归属到事项" };
    }
    const { error } = await context.supabase
      .from("mails")
      .update({
        case_id: c.data.id,
        forward_to: [c.data.requester_email],
        forward_subject: `[${c.data.case_no}] 法律顾问回复：${c.data.subject}`,
        forward_body: composeEmployeeBody({
          requesterName: c.data.requester_name,
          caseNo: c.data.case_no,
          redactedBody: mail.data.forward_body,
        }),
        ai_note: "",
      })
      .eq("id", data.mailId);
    if (error) return { ok: false, error: error.message };
    await recomputeCaseStatus(context.supabase, c.data.id);
    return { ok: true, error: null };
  });

export const skipMail = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("mails")
      .update({ forward_status: "skipped", forwarded_by: context.userId })
      .eq("id", data.id)
      .eq("forward_status", "pending")
      .select("case_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (row?.case_id) await recomputeCaseStatus(context.supabase, row.case_id);
    return { ok: true };
  });

export const approveMail = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        to: z.array(z.string().trim().toLowerCase().email().max(255)).min(1).max(10),
        subject: z.string().trim().min(1).max(300).regex(/^[^\r\n]*$/),
        body: z.string().trim().min(1).max(50000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean; error: string | null }> => {
    const db = context.supabase;
    const [lawyerRows, mail] = await Promise.all([
      db.from("lawyers").select("name, firm, emails, phone, aliases"),
      db.from("mails").select("id, kind, case_id, source_message_id, forward_status").eq("id", data.id).single(),
    ]);
    if (lawyerRows.error || mail.error || !mail.data) return { ok: false, error: "找不到这封邮件" };
    if (!mail.data.case_id) return { ok: false, error: "请先选择这封回信属于哪个事项" };

    const identity = combineLawyers(lawyerRows.data ?? []);
    const lawyerEmails = identity.emails.map((e) => e.toLowerCase());
    if (mail.data.kind === "lawyer_reply") {
      // Rule: nothing sent to an employee may carry the lawyer's contact details.
      if (data.to.some((t) => lawyerEmails.includes(t))) return { ok: false, error: "收件人不能是律师邮箱" };
      const leaks = findLawyerLeaks(`${data.subject}\n${data.body}`, identity);
      if (leaks.length > 0) {
        return { ok: false, error: `内容中仍包含律师信息（${leaks.join("、")}），请删除后再发送` };
      }
    }

    const { data: claimed, error: claimError } = await db
      .from("mails")
      .update({ forward_status: "sending", forward_to: data.to, forward_subject: data.subject, forward_body: data.body })
      .eq("id", data.id)
      .eq("forward_status", "pending")
      .select("id")
      .maybeSingle();
    if (claimError) return { ok: false, error: claimError.message };
    if (!claimed) return { ok: false, error: "这封邮件已经处理过了" };

    try {
      const result = await forwardWithNewBody({
        sourceMessageId: mail.data.source_message_id,
        to: data.to,
        subject: data.subject,
        html: textToHtml(data.body),
        dropInlineAttachments: mail.data.kind === "lawyer_reply",
      });
      await db
        .from("mails")
        .update({
          forward_status: "sent",
          forward_error: null,
          forwarded_at: new Date().toISOString(),
          forwarded_by: context.userId,
          sent_conversation_id: result.conversationId,
        })
        .eq("id", data.id);
      await recomputeCaseStatus(db, mail.data.case_id);
      return { ok: true, error: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : "发送失败";
      await db.from("mails").update({ forward_status: "pending", forward_error: message }).eq("id", data.id);
      return { ok: false, error: "发送失败，邮件未发出，请稍后重试" };
    }
  });

export const archiveCaseEvidence = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid(), mailId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { archiveAttachments } = await import("./mail-evidence.server");
    const { getOriginalMessage } = await import("./outlook.server");
    const { data: rows, error } = await context.supabase.from("mails").select("id, source_message_id, attachments").eq("case_id", data.id).eq("id", data.mailId).limit(1);
    if (error) throw new Error(error.message);
    let failed = 0;
    for (const m of rows ?? []) {
      const original = await getOriginalMessage(m.source_message_id);
      const attachments = await archiveAttachments(context.supabase, m.source_message_id, m.attachments);
      failed += attachments.filter((a) => a.error).length;
      const { error: updateError } = await context.supabase.from("mails").update({ attachments, original_to: JSON.parse(JSON.stringify(original.toRecipients ?? [])), original_cc: JSON.parse(JSON.stringify(original.ccRecipients ?? [])), evidence_checked_at: new Date().toISOString() }).eq("id", m.id);
      if (updateError) throw new Error(updateError.message);
    }
    return { checked: rows?.length ?? 0, failed };
  });
