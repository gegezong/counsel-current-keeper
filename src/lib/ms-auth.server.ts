// Self-hosted mail connection: the company's own Microsoft app registration, no Lovable relay.
// The mailbox owner signs in once at /api/mail-auth/start; the refresh token is kept encrypted in the local database.
import { dataDir } from "./db.server";

const SCOPE = "offline_access Mail.ReadWrite Mail.Send User.Read";
const PLACEHOLDER = /^(?:0{8}-|请|your|<)/i;

export interface MicrosoftApp {
  clientId: string;
  clientSecret: string;
  tenant: string;
  redirectUri: string;
}

/** The app registration from the environment, or null while it still holds placeholders. */
export function microsoftApp(): MicrosoftApp | null {
  const clientId = process.env["MS_CLIENT_ID"]?.trim() ?? "";
  const clientSecret = process.env["MS_CLIENT_SECRET"]?.trim() ?? "";
  const base = (process.env["APP_BASE_URL"] ?? "").trim().replace(/\/+$/, "");
  if (!clientId || !clientSecret || !base || PLACEHOLDER.test(clientId) || PLACEHOLDER.test(clientSecret)) return null;
  return { clientId, clientSecret, tenant: process.env["MS_TENANT"]?.trim() || "common", redirectUri: `${base}/api/mail-auth/callback` };
}

export function redirectUri(): string {
  return `${(process.env["APP_BASE_URL"] ?? "http://localhost:3000").trim().replace(/\/+$/, "")}/api/mail-auth/callback`;
}

export function authorizeUrl(app: MicrosoftApp, state: string): string {
  const params = new URLSearchParams({
    client_id: app.clientId,
    response_type: "code",
    redirect_uri: app.redirectUri,
    response_mode: "query",
    scope: SCOPE,
    state,
    prompt: "select_account",
  });
  return `https://login.microsoftonline.com/${encodeURIComponent(app.tenant)}/oauth2/v2.0/authorize?${params.toString()}`;
}

async function key(): Promise<CryptoKey> {
  const secret = process.env["SESSION_SECRET"];
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET is missing or too short");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`mail-token:${secret}`));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const fromBase64 = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

export async function seal(text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(text));
  return `${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
}

export async function unseal(sealed: string): Promise<string> {
  const [iv, data] = sealed.split(".");
  if (!iv || !data) throw new Error("Stored mail token is unreadable");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, await key(), fromBase64(data));
  return new TextDecoder().decode(plain);
}

async function sql() {
  const dir = dataDir();
  if (!dir) throw new Error("微软直连只在独立部署版中可用");
  const { localSql } = await import("./local-db.server");
  return localSql(dir);
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error_description?: string;
}

async function requestToken(app: MicrosoftApp, fields: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(app.tenant)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, scope: SCOPE, ...fields }),
  });
  const text = await response.text();
  if (!response.ok) {
    console.error(`Microsoft token request failed [${response.status}]: ${text}`);
    throw new Error(`微软授权失败 [${response.status}]，请在系统设置中重新连接邮箱`);
  }
  return JSON.parse(text) as TokenResponse;
}

async function save(tokens: TokenResponse, account: string | null, previousRefresh: string | null): Promise<string> {
  const refresh = tokens.refresh_token ?? previousRefresh;
  if (!tokens.access_token || !refresh) throw new Error("微软没有返回可长期使用的授权，请重新连接邮箱");
  const expires = new Date(Date.now() + ((tokens.expires_in ?? 3600) - 120) * 1000).toISOString();
  const db = await sql();
  db.prepare(
    "INSERT INTO mail_connection (id, account, refresh_token, access_token, expires_at) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET account = coalesce(excluded.account, account), refresh_token = excluded.refresh_token, access_token = excluded.access_token, expires_at = excluded.expires_at, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')",
  ).run(account, await seal(refresh), await seal(tokens.access_token), expires);
  return tokens.access_token;
}

/** Finishes the sign-in: swaps the code for tokens and remembers which mailbox authorised. */
export async function connectMailbox(app: MicrosoftApp, code: string): Promise<void> {
  const tokens = await requestToken(app, { grant_type: "authorization_code", code, redirect_uri: app.redirectUri });
  let account: string | null = null;
  const me = await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName", { headers: { Authorization: `Bearer ${tokens.access_token ?? ""}` } });
  if (me.ok) {
    const profile = (await me.json()) as { mail?: string | null; userPrincipalName?: string | null };
    account = (profile.mail ?? profile.userPrincipalName ?? null)?.toLowerCase() ?? null;
  }
  await save(tokens, account, null);
}

/** A valid access token for the connected mailbox, refreshed when it is about to run out. */
export async function accessToken(): Promise<string> {
  const app = microsoftApp();
  if (!app) throw new Error("尚未填写微软应用信息（MS_CLIENT_ID / MS_CLIENT_SECRET / APP_BASE_URL）");
  const row = (await sql()).prepare("SELECT refresh_token, access_token, expires_at FROM mail_connection WHERE id = 1").get();
  if (!row) throw new Error("邮箱尚未连接，请在系统设置中点“连接微软邮箱”");
  if (typeof row["access_token"] === "string" && typeof row["expires_at"] === "string" && new Date(row["expires_at"]).getTime() > Date.now()) {
    return unseal(row["access_token"]);
  }
  const refresh = await unseal(String(row["refresh_token"]));
  return save(await requestToken(app, { grant_type: "refresh_token", refresh_token: refresh }), null, refresh);
}

export async function connectedAccount(): Promise<{ connected: boolean; account: string | null }> {
  const row = (await sql()).prepare("SELECT account FROM mail_connection WHERE id = 1").get();
  return { connected: !!row, account: typeof row?.["account"] === "string" ? row["account"] : null };
}

export async function disconnectMailbox(): Promise<void> {
  (await sql()).prepare("DELETE FROM mail_connection WHERE id = 1").run();
}
