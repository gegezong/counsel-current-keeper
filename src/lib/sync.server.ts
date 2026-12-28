import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { analyzeMail } from "./ai.server";
import { listAttachments, listInboxSince } from "./outlook.server";
import {
  classifySender,
  composeEmployeeBody,
  composeLawyerBody,
  extractCaseNo,
  redactLawyerInfo,
  stripSubjectPrefixes,
} from "./redact";

type Db = SupabaseClient<Database>;

export interface SyncResult {
  ok: boolean;
  needsSetup: boolean;
  added: number;
  hasMore: boolean;
  error: string | null;
}

const BATCH = 8;

export async function recomputeCaseStatus(db: Db, caseId: string): Promise<void> {
  const { data: rows } = await db
    .from("mails")
    .select("kind, forward_status, received_at")
    .eq("case_id", caseId)
    .order("received_at", { ascending: true });
  const { data: current } = await db.from("cases").select("status").eq("id", caseId).maybeSingle();
  const list = rows ?? [];
  const pending = list.filter((m) => m.forward_status === "pending" || m.forward_status === "sending").at(-1);
  const sent = list.filter((m) => m.forward_status === "sent").at(-1);
  let status: string;
  if (pending) status = pending.kind === "employee_request" ? "待发律师" : "待转发员工";
  else if (current?.status === "已办结") status = "已办结";
  else if (sent) status = sent.kind === "employee_request" ? "等待律师回复" : "已回复员工";
  else status = "已忽略";
  await db.from("cases").update({ status, last_activity_at: new Date().toISOString() }).eq("id", caseId);
}

export async function runSync(db: Db): Promise<SyncResult> {
  const { data: settings, error: settingsError } = await db.from("app_settings").select("*").eq("id", 1).single();
  if (settingsError || !settings) {
    return { ok: false, needsSetup: false, added: 0, hasMore: false, error: "读取系统设置失败" };
  }
  if (settings.lawyer_emails.length === 0) {
    return { ok: true, needsSetup: true, added: 0, hasMore: false, error: null };
  }
  const lawyer = { name: settings.lawyer_name, emails: settings.lawyer_emails, aliases: settings.lawyer_aliases };

  try {
    const since = new Date(settings.sync_cursor).toISOString().replace(/\.\d{3}Z$/, "Z");
    const messages = await listInboxSince(since, BATCH);
    let added = 0;
    let cursor = settings.sync_cursor;

    for (const msg of messages) {
      cursor = msg.receivedDateTime;
      if (msg.isDraft) continue;
      const fromEmail = (msg.from?.emailAddress?.address ?? "").toLowerCase();
      const fromName = msg.from?.emailAddress?.name ?? "";
      const sender = classifySender(fromEmail, settings.lawyer_emails, settings.internal_domains);
      if (sender === "ignored") continue;

      const { data: existing } = await db.from("mails").select("id").eq("source_message_id", msg.id).maybeSingle();
      if (existing) continue;

      const kind = sender === "lawyer" ? ("lawyer_reply" as const) : ("employee_request" as const);
      const rawSubject = msg.subject ?? "";
      const cleanSubject = stripSubjectPrefixes(rawSubject);
      const unique = (msg.uniqueBody?.content ?? "").trim();
      const bodyText = (unique || (msg.body?.content ?? "").trim()).slice(0, 20000);
      const attachments = msg.hasAttachments
        ? (await listAttachments(msg.id)).filter((a) => !a.isInline).map((a) => ({ name: a.name, size: a.size }))
        : [];

      let summary = bodyText.replace(/\s+/g, " ").slice(0, 80);
      let category = "其他";
      let note = "";
      let redacted = redactLawyerInfo(bodyText, lawyer);
      try {
        const ai = await analyzeMail({
          kind,
          subject: cleanSubject,
          body: bodyText,
          lawyerName: settings.lawyer_name,
          lawyerAliases: settings.lawyer_aliases,
        });
        summary = ai.summary || summary;
        category = ai.category;
        if (kind === "employee_request" && !ai.relevant) note = "AI 判断这封邮件可能不是需要律师处理的事项，请确认是否忽略。";
        if (kind === "lawyer_reply" && ai.redactedBody.trim()) redacted = redactLawyerInfo(ai.redactedBody, lawyer);
      } catch (error) {
        console.error("AI analysis failed", error);
        note = "AI 暂时未能处理这封邮件，已按规则自动隐去联系方式，请人工核对内容。";
      }
      if (kind === "lawyer_reply") summary = redactLawyerInfo(summary, lawyer);

      // Find the matter this mail belongs to: the case number in the subject, then the mail thread.
      let caseRow: { id: string; case_no: string; subject: string; requester_name: string; requester_email: string } | null =
        null;
      const caseNo = extractCaseNo(rawSubject);
      if (caseNo) {
        const { data } = await db
          .from("cases")
          .select("id, case_no, subject, requester_name, requester_email")
          .eq("case_no", caseNo)
          .maybeSingle();
        caseRow = data;
      }
      if (!caseRow && kind === "lawyer_reply" && msg.conversationId) {
        const { data } = await db
          .from("mails")
          .select("cases(id, case_no, subject, requester_name, requester_email)")
          .eq("sent_conversation_id", msg.conversationId)
          .not("case_id", "is", null)
          .limit(1)
          .maybeSingle();
        caseRow = data?.cases ?? null;
      }
      if (!caseRow && kind === "employee_request") {
        // Reuse the branch/department this requester was last filed under.
        const { data: previous } = await db
          .from("cases")
          .select("branch, department")
          .eq("requester_email", fromEmail)
          .neq("department", "")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const { data, error } = await db
          .from("cases")
          .insert({
            branch: previous?.branch ?? "",
            department: previous?.department ?? "",
            consult_lawyer: settings.lawyer_name,
            subject: cleanSubject,
            requester_name: fromName || fromEmail,
            requester_email: fromEmail,
            category,
            summary,
            status: "待发律师",
          })
          .select("id, case_no, subject, requester_name, requester_email")
          .single();
        if (error || !data) throw new Error(`创建事项失败：${error?.message ?? ""}`);
        caseRow = data;
      }

      const attachmentNames = attachments.map((a) => a.name);
      let forwardTo: string[] = [];
      let forwardSubject = "";
      let forwardBody = "";
      if (kind === "employee_request" && caseRow) {
        forwardTo = settings.lawyer_emails.slice(0, 1);
        forwardSubject = `[${caseRow.case_no}] ${cleanSubject}`;
        forwardBody = composeLawyerBody({
          lawyerName: settings.lawyer_name,
          caseNo: caseRow.case_no,
          requesterName: caseRow.requester_name,
          attachmentNames,
          body: bodyText,
        });
      } else if (caseRow) {
        forwardTo = [caseRow.requester_email];
        forwardSubject = `[${caseRow.case_no}] 法律顾问回复：${caseRow.subject}`;
        forwardBody = composeEmployeeBody({
          requesterName: caseRow.requester_name,
          caseNo: caseRow.case_no,
          redactedBody: redacted,
        });
      } else {
        forwardBody = redacted;
        note = [note, "未能自动匹配到对应事项，请先选择这封回信属于哪个事项。"].filter(Boolean).join(" ");
      }

      const { error: insertError } = await db.from("mails").insert({
        case_id: caseRow?.id ?? null,
        kind,
        source_message_id: msg.id,
        conversation_id: msg.conversationId ?? null,
        from_name: fromName,
        from_email: fromEmail,
        received_at: msg.receivedDateTime,
        subject: rawSubject,
        body_text: bodyText,
        attachments,
        ai_summary: summary,
        ai_note: note,
        forward_to: forwardTo,
        forward_subject: forwardSubject,
        forward_body: forwardBody,
      });
      if (insertError) {
        if (insertError.code !== "23505") throw new Error(`保存邮件失败：${insertError.message}`);
      } else {
        added += 1;
      }
      if (caseRow) await recomputeCaseStatus(db, caseRow.id);
    }

    await db
      .from("app_settings")
      .update({ sync_cursor: cursor, last_synced_at: new Date().toISOString(), last_sync_error: null })
      .eq("id", 1);
    return { ok: true, needsSetup: false, added, hasMore: messages.length === BATCH, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "同步失败";
    console.error("Mailbox sync failed", error);
    await db
      .from("app_settings")
      .update({ last_synced_at: new Date().toISOString(), last_sync_error: message })
      .eq("id", 1);
    return { ok: false, needsSetup: false, added: 0, hasMore: false, error: message };
  }
}
