import { mailboxFromContext } from "./mailbox";
import { dataDir } from "./db.server";

const GRAPH_URL = "https://graph.microsoft.com/v1.0";
const GATEWAY_URL = "https://connector-gateway.lovable.dev/microsoft_outlook";

interface GraphInit {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  textBody?: boolean;
}

/** One Graph call: straight to Microsoft with the app's own token when self-hosted, through the Outlook connection otherwise. */
async function send(path: string, init: { method?: string; headers: Record<string, string>; body?: string }): Promise<Response> {
  if (dataDir()) {
    const { accessToken } = await import("./ms-auth.server");
    return fetch(`${GRAPH_URL}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await accessToken()}` } });
  }
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const outlookKey = process.env["MICROSOFT_OUTLOOK_API_KEY"];
  if (!lovableKey || !outlookKey) throw new Error("Outlook 邮箱尚未连接");
  return fetch(`${GATEWAY_URL}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": outlookKey } });
}

async function graph<T>(path: string, init: GraphInit = {}): Promise<T> {
  const prefer = ['IdType="ImmutableId"'];
  if (init.textBody) prefer.push('outlook.body-content-type="text"');
  const response = await send(path, {
    method: init.method ?? "GET",
    headers: { "Content-Type": "application/json", Prefer: prefer.join(", ") },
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
  toRecipients?: GraphAddress[];
  ccRecipients?: GraphAddress[];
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
  contentType: string;
  type: string;
}

/** The address of the mailbox this connection reads and sends from, or null when Outlook does not reveal it. */
export async function getMailboxAddress(): Promise<string | null> {
  const data = await graph<{ "@odata.context"?: string }>("/me/mailFolders/inbox?$select=id");
  const address = mailboxFromContext(data?.["@odata.context"]);
  if (address || !dataDir()) return address;
  return (await (await import("./ms-auth.server")).connectedAccount()).account;
}

export async function listInboxSince(sinceIso: string, top: number): Promise<InboxMessage[]> {
  const params = new URLSearchParams({
    $filter: `receivedDateTime ge ${sinceIso}`,
    $orderby: "receivedDateTime asc",
    $top: String(top),
    $select: "id,conversationId,subject,from,receivedDateTime,hasAttachments,isDraft,body,uniqueBody,toRecipients,ccRecipients",
  });
  const data = await graph<{ value?: InboxMessage[] }>(`/me/mailFolders/inbox/messages?${params.toString()}`, {
    textBody: true,
  });
  return data.value ?? [];
}

export async function getOriginalMessage(messageId: string): Promise<InboxMessage> {
  return graph<InboxMessage>(`/me/messages/${encodeURIComponent(messageId)}?$select=id,subject,from,receivedDateTime,toRecipients,ccRecipients,body`, { textBody: true });
}

export async function listAttachments(messageId: string): Promise<AttachmentInfo[]> {
  const result: AttachmentInfo[] = [];
  let path: string | null = `/me/messages/${encodeURIComponent(messageId)}/attachments?$select=id,name,size,isInline,contentType`;
  while (path) {
    const data: { value?: Array<{ id: string; name?: string; size?: number; isInline?: boolean; contentType?: string; "@odata.type"?: string }>; "@odata.nextLink"?: string } = await graph(path);
    for (const a of data.value ?? []) result.push({ id: a.id, name: a.name ?? "未命名附件", size: a.size ?? 0, isInline: a.isInline ?? false, contentType: a.contentType ?? "application/octet-stream", type: a["@odata.type"] ?? "#microsoft.graph.fileAttachment" });
    const next = data["@odata.nextLink"];
    path = next ? new URL(next).pathname.replace(/^\/v1\.0/, "") + new URL(next).search : null;
  }
  return result;
}

export async function downloadOriginalAttachment(messageId: string, attachmentId: string): Promise<Blob> {
  const response = await send(`/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}/$value`, {
    headers: { Prefer: 'IdType="ImmutableId"' },
  });
  if (!response.ok) {
    const text = await response.text();
    console.error(`Outlook attachment failed [${response.status}]: ${text}`);
    throw new Error(`读取附件失败 [${response.status}]`);
  }
  // Bound memory even if Graph metadata is incorrect.
  const reader = response.body?.getReader();
  if (!reader) throw new Error("附件内容为空");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > 25 * 1024 * 1024) { await reader.cancel(); throw new Error("附件超过 25MB，请从原邮箱另行保存"); }
    chunks.push(new Uint8Array(part.value));
  }
  return new Blob(chunks);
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
