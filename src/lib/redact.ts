// Pure rules for the legal liaison desk: lawyer contact info must never reach employees.

export interface LawyerIdentity {
  name: string;
  emails: string[];
  aliases: string[];
}

export interface LawyerRecord {
  name: string;
  firm: string;
  emails: string[];
  phone: string;
  aliases: string[];
}

/** Every configured lawyer is hidden from employees, not only the one who wrote the reply. */
export function combineLawyers(lawyers: LawyerRecord[]): LawyerIdentity {
  return {
    name: "",
    emails: lawyers.flatMap((l) => l.emails),
    aliases: lawyers.flatMap((l) => [l.name, l.firm, l.phone, ...l.aliases]).map((t) => t.trim()).filter(Boolean),
  };
}

export const LAWYER_PLACEHOLDER = "法律顾问";

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const MOBILE_RE = /(?<!\d)(?:\+?86[-\s]?)?1[3-9]\d[-\s]?\d{4}[-\s]?\d{4}(?!\d)/g;
const LANDLINE_RE = /(?<!\d)(?:\(0\d{2,3}\)\s?|0\d{2,3}[-\s])\d{7,8}(?:[-\s]\d{1,5})?(?!\d)/g;
const CASE_NO_RE = /FW-\d{4}-\d{4,}/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function lawyerTerms(lawyer: LawyerIdentity): string[] {
  return [lawyer.name, ...lawyer.aliases]
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);
}

/** Removes every email address, phone number and configured lawyer name from text. */
export function redactLawyerInfo(text: string, lawyer: LawyerIdentity): string {
  let out = text.replace(EMAIL_RE, "[已隐去]").replace(MOBILE_RE, "[已隐去]").replace(LANDLINE_RE, "[已隐去]");
  for (const term of lawyerTerms(lawyer)) {
    out = out.replace(new RegExp(escapeRegExp(term) + "(?:律师)?", "gi"), LAWYER_PLACEHOLDER);
  }
  return out;
}

/** Lists lawyer contact details still present in text; empty means safe to send to an employee. */
export function findLawyerLeaks(text: string, lawyer: LawyerIdentity): string[] {
  const lower = text.toLowerCase();
  const leaks = new Set<string>();
  const lawyerDomains = new Set<string>();
  for (const email of lawyer.emails) {
    const e = email.trim().toLowerCase();
    if (!e) continue;
    if (lower.includes(e)) leaks.add(e);
    const domain = e.split("@")[1];
    if (domain) lawyerDomains.add(domain);
  }
  for (const found of text.match(EMAIL_RE) ?? []) {
    const domain = found.toLowerCase().split("@")[1];
    if (domain && lawyerDomains.has(domain)) leaks.add(found.toLowerCase());
  }
  for (const term of lawyerTerms(lawyer)) {
    if (lower.includes(term.toLowerCase())) leaks.add(term);
  }
  return [...leaks];
}

export function extractCaseNo(subject: string): string | null {
  const m = CASE_NO_RE.exec(subject);
  return m ? m[0].toUpperCase() : null;
}

export function stripSubjectPrefixes(subject: string): string {
  let s = subject.replace(/\[FW-\d{4}-\d{4,}\]/gi, "").trim();
  let prev = "";
  while (prev !== s) {
    prev = s;
    s = s.replace(/^(re|fw|fwd|回复|答复|转发)\s*[:：]\s*/i, "").trim();
  }
  return s || "（无主题）";
}

export type SenderKind = "lawyer" | "employee" | "ignored";

/** Lawyer addresses are lawyer mail; with company domains set, only those domains count as employees. */
export function classifySender(email: string, lawyerEmails: string[], internalDomains: string[]): SenderKind {
  const e = email.trim().toLowerCase();
  if (!e) return "ignored";
  if (lawyerEmails.some((l) => l.trim().toLowerCase() === e)) return "lawyer";
  const domains = internalDomains.map((d) => d.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);
  if (domains.length === 0) return "employee";
  const domain = e.split("@")[1] ?? "";
  return domains.includes(domain) ? "employee" : "ignored";
}

export function textToHtml(text: string): string {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:'Microsoft YaHei',sans-serif;font-size:14px;line-height:1.7">${escaped.replace(/\r?\n/g, "<br>")}</div>`;
}

export function composeLawyerBody(p: {
  lawyerName: string;
  caseNo: string;
  requesterName: string;
  attachmentNames: string[];
  body: string;
}): string {
  return [
    `${p.lawyerName || ""}律师，您好：`,
    "",
    "以下事项请协助处理。",
    `【事项编号】${p.caseNo}`,
    `【提交人】${p.requesterName || "公司同事"}`,
    ...(p.attachmentNames.length ? [`【附件】${p.attachmentNames.join("、")}`] : []),
    "",
    "—— 事项内容 ——",
    p.body.trim(),
    "",
    "（回复时请保留邮件主题中的事项编号，便于归档。谢谢！）",
  ].join("\n");
}

export function composeEmployeeBody(p: { requesterName: string; caseNo: string; redactedBody: string }): string {
  return [
    `${p.requesterName || "您好"}，您好：`,
    "",
    `您提交的事项（${p.caseNo}）已收到法律顾问的回复，内容如下：`,
    "",
    p.redactedBody.trim(),
    "",
    "如需进一步沟通，请直接回复本邮件，由法务对接人统一转交。",
  ].join("\n");
}
