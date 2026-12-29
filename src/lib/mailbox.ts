/** Reads the mailbox address out of a Graph "@odata.context" value such as ...#users('a%40b.com')/mailFolders/... */
export function mailboxFromContext(context: string | undefined): string | null {
  const match = context ? /users\('([^']+)'\)/.exec(context) : null;
  if (!match?.[1]) return null;
  let address: string;
  try {
    address = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return /^[^\s@]+@[^\s@]+$/.test(address) ? address.toLowerCase() : null;
}
