import { createFileRoute } from "@tanstack/react-router";

// Called on a schedule; only ingests mail and prepares drafts, never sends anything.
export const Route = createFileRoute("/api/public/hooks/sync-mail")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { dataDir, getDb } = await import("@/lib/db.server");
        if (dataDir()) {
          // Self-hosted: the start script calls this with the install's own CRON_SECRET.
          const { sameSecret } = await import("@/lib/password.server");
          const secret = process.env["CRON_SECRET"] ?? "";
          const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
          if (secret.length < 16) return new Response("Server configuration error", { status: 500 });
          if (!sameSecret(token, secret)) return new Response("Unauthorized", { status: 401 });
        } else {
          const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
          const denied = await authenticateCronRequest(request);
          if (denied) return denied;
        }
        const { runSync } = await import("@/lib/sync.server");
        const result = await runSync(await getDb());
        return Response.json({ ok: result.ok, added: result.added });
      },
    },
  },
});
