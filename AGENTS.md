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
- Sign-in: the user left Lovable Auth for the app's own username + password accounts (`staff_accounts`, scrypt hashes, encrypted cookie session in `staff-session.server.ts`, attempt limits in `staff-accounts.server.ts`). Do not move sign-in back to Lovable Auth; its generated files and `/api/auth` stay in place unused. DingTalk sign-in is planned later beside a local admin. Why: the app must end up self-hosted on the company's server.
- Access: every table is closed to `anon` and `authenticated`; data is read and written only in server functions behind `requireStaffSession` (`src/lib/staff-auth.ts`), which checks the session and hands out the service-role client. Never use `requireSupabaseAuth` or browser-side table queries.
- First admin: username `admin`, created once at first sign-in from the `ADMIN_INITIAL_PASSWORD` secret when `staff_accounts` is empty; never seed passwords. New and reset accounts get a one-time random password that must be changed at first sign-in.
- Outbound mail goes only through `approveMail` in `src/lib/desk.functions.ts`; the cron route `/api/public/hooks/sync-mail` only ingests and drafts, never sends. Why: every send needs a human confirmation.
- Mail is forwarded with Graph `createForward` + body replacement (`src/lib/outlook.server.ts`) so attachments carry over and no quoted original leaks.
- Redaction and sender rules are pure functions in `src/lib/redact.ts`, tested in `src/test/redact.test.ts`; `approveMail` re-checks leaks server-side.
- No AI: summaries and redaction are rule-based only (`redact.ts`); do not add model calls unless the user asks. Why: the user wants no AI cost.
- Lawyers live in the `lawyers` table (many, one default); redaction and leak checks always use `combineLawyers` over the whole list, never a single lawyer. Why: any listed lawyer's contact details must stay hidden from employees.

- Staff management (`staff.functions.ts`): any liaison can add, rename, reset the password of, disable or enable other accounts; disabling or resetting raises `session_version` to end open logins; staff cannot disable themselves.
- The liaison mailbox is whichever account the linked Outlook connection authorised; the app only reads its address (`getMailboxAddress`) and never stores or edits it.
- Mail evidence uses the private `mail-evidence` bucket; stored paths are resolved from mail rows behind the local staff session, never from caller-supplied paths. Why: original contacts and attachments must not become public.

- Remark images use `case_remark_images` metadata and private `mail-evidence` storage; resolve paths only from stored rows behind the local staff session. Why: manual evidence must remain private and separate from outbound mail.
