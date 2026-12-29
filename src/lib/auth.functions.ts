import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSignedInStaff } from "./staff-auth";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./staff-rules";

/** Who is signed in, for route guards and the sidebar. Never holds the session token. */
export const getCurrentStaff = createServerFn({ method: "GET" }).handler(async () => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  const { currentStaff } = await import("./staff-session.server");
  setResponseHeader("Cache-Control", "private, no-store");
  return currentStaff();
});

export const signIn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        username: z.string().trim().toLowerCase().min(1).max(40),
        password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { signInWithPassword } = await import("./staff-accounts.server");
    return signInWithPassword(data.username, data.password);
  });

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  const { endStaffSession } = await import("./staff-session.server");
  await endStaffSession();
  return { ok: true };
});

export const changePassword = createServerFn({ method: "POST" })
  .middleware([requireSignedInStaff])
  .inputValidator((d) =>
    z
      .object({
        current: z.string().min(1).max(MAX_PASSWORD_LENGTH),
        next: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { changeOwnPassword } = await import("./staff-accounts.server");
    return changeOwnPassword(context.staff, data.current, data.next);
  });
