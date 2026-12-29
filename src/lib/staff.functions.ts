import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaffSession } from "./staff-auth";
import { isValidUsername } from "./staff-rules";

// Liaison accounts live in staff_accounts; every function here checks the caller's session first.
export const listStaff = createServerFn({ method: "GET" })
  .middleware([requireStaffSession])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("staff_accounts")
      .select("id, username, display_name, enabled, must_change_password")
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) throw new Error(error.message);
    return data.map((a) => ({
      id: a.id,
      username: a.username,
      name: a.display_name,
      enabled: a.enabled,
      pending: a.must_change_password,
      self: a.id === context.userId,
    }));
  });

export const addStaff = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) =>
    z
      .object({
        username: z.string().trim().toLowerCase().refine(isValidUsername),
        name: z.string().trim().min(1).max(80),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { createStaffAccount } = await import("./staff-accounts.server");
    return createStaffAccount(data.username, data.name);
  });

export const renameStaff = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("staff_accounts").update({ display_name: data.name }).eq("id", data.id);
    if (error) return { ok: false, error: "未能保存姓名，请稍后重试。" };
    return { ok: true, error: null };
  });

export const resetStaffPassword = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const accounts = await import("./staff-accounts.server");
    return accounts.resetStaffPassword(context.userId, data.id);
  });

export const setStaffEnabled = createServerFn({ method: "POST" })
  .middleware([requireStaffSession])
  .inputValidator((d) => z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { setStaffAccountEnabled } = await import("./staff-accounts.server");
    return setStaffAccountEnabled(context.userId, data.id, data.enabled);
  });
