import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canChangeStaffState } from "./staff-rules";
import { requireStaff } from "./staff-access.server";

// Only accounts on the staff_members list are liaison staff; every function here checks the caller first.
export const listStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ pageToken: z.string().max(4096).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireStaff(context.supabase);
    const { getIdentity } = await import("./identity.server");
    const { User_State } = await import("@lovableapis/identity");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const members = await supabaseAdmin.from("staff_members").select("user_id").not("user_id", "is", null);
    if (members.error) throw new Error(members.error.message);
    const allowed = new Set(members.data.map((m) => m.user_id));
    const { users, nextPageToken } = await getIdentity().listUsers({ pageSize: 50, ...(data.pageToken ? { pageToken: data.pageToken } : {}) });
    return {
      users: (users ?? []).map((u) => ({
        id: u.name.split("/").at(-1) ?? "",
        name: u.displayName,
        email: u.email,
        enabled: u.state !== User_State.DISABLED && allowed.has(u.name.split("/").at(-1) ?? ""),
        self: u.name.split("/").at(-1) === context.userId,
      })),
      nextPageToken: nextPageToken || null,
    };
  });

export const inviteStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ email: z.string().trim().toLowerCase().email().max(255) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireStaff(context.supabase);
    const { getRequest } = await import("@tanstack/react-start/server");
    const { getIdentity, identityErrorMessage } = await import("./identity.server");
    const { IdentityError } = await import("@lovableapis/identity");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const request = getRequest();
    // Identity API validates that this origin belongs to this app and is published.
    const origin = request.headers.get("origin") || new URL(request.url).origin;
    // The invited email goes on the staff list first; the sign-in hook links the account when the person signs in.
    const added = await supabaseAdmin.from("staff_members").upsert({ email: data.email }, { onConflict: "email", ignoreDuplicates: true });
    if (added.error) {
      console.error("Could not add staff member", added.error);
      return { ok: false, error: "未能把这位同事加入对接人名单，请稍后重试。" };
    }
    try {
      await getIdentity().inviteUser({ email: data.email, origin, languageCode: "zh-CN" });
      return { ok: true, error: null };
    } catch (error) {
      // An existing account keeps its place on the list and gets access at its next sign-in.
      if (!(error instanceof IdentityError && error.reason === "EMAIL_ALREADY_EXISTS")) {
        await supabaseAdmin.from("staff_members").delete().eq("email", data.email).is("user_id", null);
      }
      return { ok: false, error: identityErrorMessage(error) };
    }
  });

export const renameStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireStaff(context.supabase);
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
    await requireStaff(context.supabase);
    if (!canChangeStaffState(context.userId, data.id, data.enabled)) return { ok: false, error: "不能停用您自己的账号，请由另一位对接人操作。" };
    const { getIdentity, identityErrorMessage } = await import("./identity.server");
    const { User_State } = await import("@lovableapis/identity");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const identity = getIdentity();
    try {
      if (!data.enabled) {
        // Off the list first, so data access ends at once even while an old login is still open.
        const removed = await supabaseAdmin.from("staff_members").delete().eq("user_id", data.id);
        if (removed.error) throw new Error(removed.error.message);
      }
      const user = await identity.updateUser(data.id, { state: data.enabled ? User_State.ENABLED : User_State.DISABLED });
      if (data.enabled) {
        const email = user.email?.trim().toLowerCase() || null;
        const linked = email
          ? await supabaseAdmin.from("staff_members").update({ user_id: data.id }).eq("email", email).is("user_id", null).select("id")
          : null;
        if (linked?.error) throw new Error(linked.error.message);
        if (!linked?.data?.length) {
          const added = await supabaseAdmin
            .from("staff_members")
            .upsert({ user_id: data.id, email }, { onConflict: "user_id", ignoreDuplicates: true });
          if (added.error) throw new Error(added.error.message);
        }
      }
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
