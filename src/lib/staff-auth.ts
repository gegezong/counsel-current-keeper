import { createMiddleware } from "@tanstack/react-start";

// Every data function runs behind this: it checks the local account session, then hands out the
// service-role client, because the tables are closed to the public database roles.
export const requireStaffSession = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { requireStaffAccount } = await import("./staff-session.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const staff = await requireStaffAccount();
  return next({ context: { supabase: supabaseAdmin, userId: staff.id, staff } });
});

/** For the change-password form only: also lets in an account that still has its one-time password. */
export const requireSignedInStaff = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { requireStaffAccount } = await import("./staff-session.server");
  const staff = await requireStaffAccount({ allowPasswordChange: true });
  return next({ context: { staff } });
});
