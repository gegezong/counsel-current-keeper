import { createMiddleware } from "@tanstack/react-start";

// Every data function runs behind this: it checks the local account session, then hands out the
// server-side database client (local SQLite when self-hosted, the closed hosted tables otherwise).
export const requireStaffSession = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { requireStaffAccount } = await import("./staff-session.server");
  const { getDb } = await import("./db.server");
  const staff = await requireStaffAccount();
  return next({ context: { supabase: await getDb(), userId: staff.id, staff } });
});

/** For the change-password form only: also lets in an account that still has its one-time password. */
export const requireSignedInStaff = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { requireStaffAccount } = await import("./staff-session.server");
  const staff = await requireStaffAccount({ allowPasswordChange: true });
  return next({ context: { staff } });
});
