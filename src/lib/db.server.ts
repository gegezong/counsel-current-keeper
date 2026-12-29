import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** The folder of the self-hosted install (SQLite file + stored files), or null when running on Lovable Cloud. */
export function dataDir(): string | null {
  const dir = process.env["DATA_DIR"]?.trim();
  return dir ? dir : null;
}

/** The one place server code gets its database from: local SQLite when DATA_DIR is set, the hosted one otherwise. */
export async function getDb(): Promise<SupabaseClient<Database>> {
  const dir = dataDir();
  if (dir) {
    const { localClient } = await import("./local-db.server");
    return localClient(dir);
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
