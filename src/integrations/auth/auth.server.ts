// Created by the Lovable Auth integration. Edit to tune SDK options; it is
// only re-created when deleted.
import { createAuthServer, type AuthServer } from "@lovable.dev/lovable-auth-js/server";

import { AUTH_SETUP } from "@/integrations/auth/setup";

let instance: AuthServer | null = null;

export function getAuth(): AuthServer {
  if (!instance) {
    instance = createAuthServer({
      setup: AUTH_SETUP,
      trustRequestOrigin: true,
      errorURL: "/",
      hooks: {
        session: {
          create: {
            // Links an invited liaison's account to their row on the staff list, matched by invited email.
            before: async ({ user }) => {
              const email = user.email?.trim().toLowerCase();
              if (!email) return;
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { error } = await supabaseAdmin
                .from("staff_members")
                .update({ user_id: user.id })
                .eq("email", email)
                .is("user_id", null);
              if (error) console.error("Could not link staff account", error);
            },
          },
        },
      },
    });
  }
  return instance;
}
