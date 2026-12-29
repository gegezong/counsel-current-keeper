import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canChangeStaffState } from "./staff-rules";

// All invited, signed-in accounts are trusted liaison staff in this single-role app.
export const listStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ pageToken: z.string().max(4096).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { getIdentity } = await import("./identity.server");
    const { User_State } = await import("@lovableapis/identity");
    const { users, nextPageToken } = await getIdentity().listUsers({ pageSize: 50, ...(data.pageToken ? { pageToken: data.pageToken } : {}) });
    return {
      users: (users ?? []).map((u) => ({
        id: u.name.split("/").at(-1) ?? "",
        name: u.displayName,
        email: u.email,
        enabled: u.state !== User_State.DISABLED,
        self: u.name.split("/").at(-1) === context.userId,
      })),
      nextPageToken: nextPageToken || null,
    };
  });

export const inviteStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ email: z.string().trim().toLowerCase().email().max(255) }).parse(d))
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { getIdentity, identityErrorMessage } = await import("./identity.server");
    const request = getRequest();
    // Identity API validates that this origin belongs to this app and is published.
    const origin = request.headers.get("origin") || new URL(request.url).origin;
    try {
      await getIdentity().inviteUser({ email: data.email, origin, languageCode: "zh-CN" });
      return { ok: true, error: null };
    } catch (error) {
      return { ok: false, error: identityErrorMessage(error) };
    }
  });

export const renameStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data }) => {
    const { getIdentity, identityErrorMessage } = await import("./identity.server");
    try {
      await getIdentity().updateUser(data.id, { displayName: data.name });
      return { ok: true, error: null };
    } catch (error) {
      return { ok: false, error: identityErrorMessage(error) };
    }
  });

export const setStaffEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!canChangeStaffState(context.userId, data.id, data.enabled)) return { ok: false, error: "不能停用您自己的账号，请由另一位对接人操作。" };
    const { getIdentity, identityErrorMessage } = await import("./identity.server");
    const { User_State } = await import("@lovableapis/identity");
    const identity = getIdentity();
    try {
      await identity.updateUser(data.id, { state: data.enabled ? User_State.ENABLED : User_State.DISABLED });
      if (!data.enabled) {
        try {
          await identity.revokeSessions(data.id);
        } catch (error) {
          console.error("Staff sessions could not be revoked", error);
          return { ok: true, error: "账号已停用，但未能结束已有登录；请稍后再次停用以重试。" };
        }
      }
      return { ok: true, error: null };
    } catch (error) {
      return { ok: false, error: identityErrorMessage(error) };
    }
  });
