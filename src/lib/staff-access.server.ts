import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** True when the signed-in caller is on the liaison staff list. Pass the caller's own client, never the admin client. */
export async function isStaff(db: SupabaseClient<Database>): Promise<boolean> {
  const { data, error } = await db.rpc("is_staff");
  if (error) throw new Error(error.message);
  return data === true;
}

export async function requireStaff(db: SupabaseClient<Database>): Promise<void> {
  if (!(await isStaff(db))) throw new Error("Forbidden: 您的账号不在法务对接人名单中");
}
