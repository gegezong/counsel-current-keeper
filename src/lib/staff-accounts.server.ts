import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { getDb } from "./db.server";
import { hashPassword, randomPassword, sameSecret, verifyPassword } from "./password.server";
import { ADMIN_USERNAME, MIN_PASSWORD_LENGTH, canChangeStaffState } from "./staff-rules";
import { startStaffSession, type Staff } from "./staff-session.server";

const WRONG = "账号或密码不正确";
const TOO_MANY = "尝试次数过多，请 15 分钟后再试。";

/** Takes one attempt for this person from this address, then one for the person overall; false means refuse. */
async function takeAttempts(id: string): Promise<{ allowed: boolean; keys: [string, string] }> {
  const db = await getDb();
  const address = getRequestHeader("cf-connecting-ip") ?? getRequestIP() ?? "none";
  const keys: [string, string] = [`person:${id}:${address}`, `person:${id}`];
  const first = await db.rpc("take_sign_in_attempt", { _key: keys[0], _limit: 5, _window: "15 minutes" });
  if (first.error || first.data !== true) return { allowed: false, keys };
  const second = await db.rpc("take_sign_in_attempt", { _key: keys[1], _limit: 50, _window: "1 hour" });
  if (second.error || second.data !== true) return { allowed: false, keys };
  return { allowed: true, keys };
}

async function clearAttempts(keys: [string, string]): Promise<void> {
  const db = await getDb();
  await db.from("sign_in_attempts").delete().in("key", keys);
}

export interface SignInResult {
  ok: boolean;
  error: string | null;
}

export async function signInWithPassword(username: string, password: string): Promise<SignInResult> {
  const db = await getDb();
  const found = await db
    .from("staff_accounts")
    .select("id, password_hash, enabled, session_version")
    .eq("username", username)
    .maybeSingle();
  if (found.error) throw new Error(found.error.message);
  let account = found.data;

  const attempt = await takeAttempts(account?.id ?? username);
  if (!attempt.allowed) return { ok: false, error: TOO_MANY };

  if (!account) {
    // The very first administrator: created once from the password the owner saved as a secret.
    const initial = process.env["ADMIN_INITIAL_PASSWORD"] ?? "";
    const { count, error } = await db.from("staff_accounts").select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    const canBootstrap = username === ADMIN_USERNAME && count === 0 && initial.length >= MIN_PASSWORD_LENGTH;
    if (!canBootstrap || !sameSecret(password, initial)) {
      // Same work as a real check, so a missing name answers no faster than a wrong password.
      await hashPassword(password);
      return { ok: false, error: WRONG };
    }
    const created = await db
      .from("staff_accounts")
      .insert({ username: ADMIN_USERNAME, display_name: "管理员", password_hash: await hashPassword(password) })
      .select("id, password_hash, enabled, session_version")
      .single();
    if (created.error) return { ok: false, error: WRONG };
    account = created.data;
  } else if (!(await verifyPassword(password, account.password_hash)) || !account.enabled) {
    return { ok: false, error: WRONG };
  }

  await clearAttempts(attempt.keys);
  await startStaffSession(account.id, account.session_version);
  return { ok: true, error: null };
}

export async function changeOwnPassword(staff: Staff, current: string, next: string): Promise<SignInResult> {
  const db = await getDb();
  const attempt = await takeAttempts(staff.id);
  if (!attempt.allowed) return { ok: false, error: TOO_MANY };
  const { data: account, error } = await db
    .from("staff_accounts")
    .select("password_hash, session_version")
    .eq("id", staff.id)
    .single();
  if (error) throw new Error(error.message);
  if (!(await verifyPassword(current, account.password_hash))) return { ok: false, error: "当前密码不正确" };
  await clearAttempts(attempt.keys);
  if (current === next) return { ok: false, error: "新密码不能与当前密码相同" };
  const version = account.session_version + 1;
  const updated = await db
    .from("staff_accounts")
    .update({ password_hash: await hashPassword(next), session_version: version, must_change_password: false })
    .eq("id", staff.id);
  if (updated.error) throw new Error(updated.error.message);
  // Other open logins end; this one continues with the new version.
  await startStaffSession(staff.id, version);
  return { ok: true, error: null };
}

export interface PasswordResult {
  ok: boolean;
  error: string | null;
  /** Shown once to the person who created or reset the account. */
  password: string | null;
}

export async function createStaffAccount(username: string, name: string): Promise<PasswordResult> {
  const db = await getDb();
  const password = randomPassword();
  const { error } = await db.from("staff_accounts").insert({
    username,
    display_name: name,
    password_hash: await hashPassword(password),
    must_change_password: true,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "这个登录账号已经存在，请换一个。", password: null };
    console.error("Could not create staff account", error);
    return { ok: false, error: "未能创建账号，请稍后重试。", password: null };
  }
  return { ok: true, error: null, password };
}

async function nextVersion(id: string): Promise<number | null> {
  const db = await getDb();
  const { data } = await db.from("staff_accounts").select("session_version").eq("id", id).maybeSingle();
  return data ? data.session_version + 1 : null;
}

export async function resetStaffPassword(actorId: string, id: string): Promise<PasswordResult> {
  const db = await getDb();
  if (actorId === id) return { ok: false, error: "修改自己的密码请使用左下角的“修改密码”。", password: null };
  const version = await nextVersion(id);
  if (version === null) return { ok: false, error: "找不到这个账号。", password: null };
  const password = randomPassword();
  const { error } = await db
    .from("staff_accounts")
    .update({ password_hash: await hashPassword(password), session_version: version, must_change_password: true })
    .eq("id", id);
  if (error) return { ok: false, error: "未能重置密码，请稍后重试。", password: null };
  // A reset also lifts any lock from wrong attempts, for all addresses.
  await db.from("sign_in_attempts").delete().like("key", `person:${id}%`);
  return { ok: true, error: null, password };
}

export async function setStaffAccountEnabled(actorId: string, id: string, enabled: boolean): Promise<SignInResult> {
  const db = await getDb();
  if (!canChangeStaffState(actorId, id, enabled)) return { ok: false, error: "不能停用您自己的账号，请由另一位对接人操作。" };
  const version = await nextVersion(id);
  if (version === null) return { ok: false, error: "找不到这个账号。" };
  // Raising the version ends every open login of this account at once.
  const { error } = await db.from("staff_accounts").update({ enabled, session_version: version }).eq("id", id);
  if (error) return { ok: false, error: "操作失败，请稍后重试。" };
  return { ok: true, error: null };
}
