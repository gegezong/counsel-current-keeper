import { mailboxFromContext } from "./mailbox";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/microsoft_outlook";

interface GraphInit {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  textBody?: boolean;
}

async function graph<T>(path: string, init: GraphInit = {}): Promise<T> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const outlookKey = process.env["MICROSOFT_OUTLOOK_API_KEY"];
  if (!lovableKey || !outlookKey) throw new Error("Outlook 邮箱尚未连接");
  const prefer = ['IdType="ImmutableId"'];
  if (init.textBody) prefer.push('outlook.body-content-type="text"');
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": outlookKey,
      "Content-Type": "application/json",
      Prefer: prefer.join(", "),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Outlook request failed [${response.status}] ${init.method ?? "GET"} ${path}: ${errorBody}`);
    throw new Error(`Outlook 请求失败 [${response.status}]: ${errorBody.slice(0, 300)}`);
  }
  if (response.status === 202 || response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

interface GraphAddress {
  emailAddress?: { name?: string; address?: string };
}

export interface InboxMessage {
  id: string;
  conversationId?: string;
  subject?: string;
  from?: GraphAddress;
  receivedDateTime: string;
  hasAttachments?: boolean;
  isDraft?: boolean;
  body?: { content?: string };
  uniqueBody?: { content?: string };
}

export interface AttachmentInfo {
  id: string;
  name: string;
  size: number;
  isInline: boolean;
}

/** The address of the mailbox this connection reads and sends from, or null when Outlook does not reveal it. */
export async function getMailboxAddress(): Promise<string | null> {
  const data = await graph<{ "@odata.context"?: string }>("/me/mailFolders/inbox?$select=id");
  return mailboxFromContext(data?.["@odata.context"]);
}

export async function listInboxSince(sinceIso: string, top: number): Promise<InboxMessage[]> {
  const params = new URLSearchParams({
    $filter: `receivedDateTime ge ${sinceIso}`,
    $orderby: "receivedDateTime asc",
    $top: String(top),
    $select: "id,conversationId,subject,from,receivedDateTime,hasAttachments,isDraft,body,uniqueBody",
  });
  const data = await graph<{ value?: InboxMessage[] }>(`/me/mailFolders/inbox/messages?${params.toString()}`, {
    textBody: true,
  });
  return data.value ?? [];
}

export async function listAttachments(messageId: string): Promise<AttachmentInfo[]> {
  const data = await graph<{ value?: Array<{ id: string; name?: string; size?: number; isInline?: boolean }> }>(
    `/me/messages/${encodeURIComponent(messageId)}/attachments?$select=id,name,size,isInline`,
  );
  return (data.value ?? []).map((a) => ({
    id: a.id,
    name: a.name ?? "未命名附件",
    size: a.size ?? 0,
    isInline: a.isInline ?? false,
  }));
}

/** Forwards a received mail with its attachments, replacing the whole body so nothing quoted leaks. */
export async function forwardWithNewBody(p: {
  sourceMessageId: string;
  to: string[];
  subject: string;
  html: string;
  dropInlineAttachments: boolean;
}): Promise<{ conversationId: string | null }> {
  const draft = await graph<{ id: string }>(`/me/messages/${encodeURIComponent(p.sourceMessageId)}/createForward`, {
    method: "POST",
    body: {},
  });
  const draftPath = `/me/messages/${encodeURIComponent(draft.id)}`;
  try {
    const patched = await graph<{ conversationId?: string }>(draftPath, {
      method: "PATCH",
      body: {
        subject: p.subject,
        body: { contentType: "HTML", content: p.html },
        toRecipients: p.to.map((address) => ({ emailAddress: { address } })),
        ccRecipients: [],
        bccRecipients: [],
      },
    });
    if (p.dropInlineAttachments) {
      const attachments = await listAttachments(draft.id);
      for (const a of attachments) {
        if (a.isInline) {
          await graph(`${draftPath}/attachments/${encodeURIComponent(a.id)}`, { method: "DELETE" });
        }
      }
    }
    await graph(`${draftPath}/send`, { method: "POST" });
    return { conversationId: patched?.conversationId ?? null };
  } catch (error) {
    try {
      await graph(draftPath, { method: "DELETE" });
    } catch {
      // The unsent draft stays in the Drafts folder; nothing was sent.
    }
    throw error;
  }
}
