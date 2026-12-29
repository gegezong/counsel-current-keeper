<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Access: sign-up is off; RLS on every table is `to authenticated using (is_staff())`, backed by `staff_members` (written only by the service-role client in `staff.functions.ts` and the sign-in hook in `auth.server.ts`). Server functions that touch no table call `requireStaff` first. Why: project editors are auto-signed-in to the preview, so "signed in" alone is not "staff".
- Outbound mail goes only through `approveMail` in `src/lib/desk.functions.ts`; the cron route `/api/public/hooks/sync-mail` only ingests and drafts, never sends. Why: every send needs a human confirmation.
- Mail is forwarded with Graph `createForward` + body replacement (`src/lib/outlook.server.ts`) so attachments carry over and no quoted original leaks.
- Redaction and sender rules are pure functions in `src/lib/redact.ts`, tested in `src/test/redact.test.ts`; `approveMail` re-checks leaks server-side.
- AI calls use `@lovable.dev/ai-gateway` `streamResponse` in `src/lib/ai.server.ts`; regenerate types with `bunx ai-gateway generate --model <slug>` when changing models.
- Lawyers live in the `lawyers` table (many, one default); redaction and leak checks always use `combineLawyers` over the whole list, never a single lawyer. Why: any listed lawyer's contact details must stay hidden from employees.

- Staff account management uses the Lovable Identity API in `identity.server.ts` through `staff.functions.ts`: inviting adds the email to `staff_members`, disabling removes the row and revokes sessions; staff cannot disable themselves. Why: multiple liaison staff share one Outlook connection without a separate role system.
- The liaison mailbox is whichever account the linked Outlook connection authorised; the app only reads its address (`getMailboxAddress`) and never stores or edits it.
