import { getCookie, useSession } from "@tanstack/react-start/server";
import { dataDir, getDb } from "./db.server";

export interface Staff {
  id: string;
  username: string;
  name: string;
  mustChangePassword: boolean;
}

interface SessionData {
  staffId?: string;
  v?: number;
}

const COOKIE_NAME = "legal-desk-staff";

// Built per call: env is injected per request. The preview iframe needs None + Partitioned.
function sessionConfig() {
  const password = process.env["SESSION_SECRET"];
  if (!password || password.length < 32) throw new Error("SESSION_SECRET is missing or too short");
  return {
    password,
    name: COOKIE_NAME,
    maxAge: 60 * 60 * 12,
    // Self-hosted: a plain first-party cookie, sent over http only when the site address itself is http.
    cookie: dataDir()
      ? { sameSite: "lax" as const, secure: !(process.env["APP_BASE_URL"] ?? "").startsWith("http://"), httpOnly: true, path: "/" }
      : { sameSite: "none" as const, secure: true, httpOnly: true, partitioned: true, path: "/" },
  };
}

export async function startStaffSession(staffId: string, version: number): Promise<void> {
  const session = await useSession<SessionData>(sessionConfig());
  await session.update({ staffId, v: version });
}

export async function endStaffSession(): Promise<void> {
  const session = await useSession<SessionData>(sessionConfig());
  await session.clear();
}

/** The signed-in liaison, re-read from the database on every request; null when signed out, disabled or the password changed. */
export async function currentStaff(): Promise<Staff | null> {
  if (!getCookie(COOKIE_NAME)) return null;
  const session = await useSession<SessionData>(sessionConfig());
  const { staffId, v } = session.data;
  if (!staffId) return null;
  const db = await getDb();
  const { data, error } = await db
    .from("staff_accounts")
    .select("id, username, display_name, enabled, session_version, must_change_password")
    .eq("id", staffId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || !data.enabled || data.session_version !== v) return null;
  return { id: data.id, username: data.username, name: data.display_name, mustChangePassword: data.must_change_password };
}

export async function requireStaffAccount(options: { allowPasswordChange?: boolean } = {}): Promise<Staff> {
  const staff = await currentStaff();
  if (!staff) throw new Error("Unauthorized: 请先登录");
  if (staff.mustChangePassword && !options.allowPasswordChange) throw new Error("Unauthorized: 请先修改初始密码");
  return staff;
}
