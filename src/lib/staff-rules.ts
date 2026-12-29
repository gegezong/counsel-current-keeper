export function canChangeStaffState(actorId: string, targetId: string, enabled: boolean): boolean {
  return enabled || actorId !== targetId;
}

// Every liaison can manage accounts and settings, so every password follows the admin length.
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `密码至少需要 ${MIN_PASSWORD_LENGTH} 位`;
  if (password.length > MAX_PASSWORD_LENGTH) return "密码太长了";
  return null;
}

export const ADMIN_USERNAME = "admin";

/** Sign-in names: 3–40 lower-case letters, digits, dot, dash or underscore, starting with a letter or digit. */
export function isValidUsername(username: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(username);
}
