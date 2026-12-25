import { createFileRoute } from "@tanstack/react-router";

// Called on a schedule; only ingests mail and prepares drafts, never sends anything.
export const Route = createFileRoute("/api/public/hooks/sync-mail")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runSync } = await import("@/lib/sync.server");
        const result = await runSync(supabaseAdmin);
        return Response.json({ ok: result.ok, added: result.added });
      },
    },
  },
});
