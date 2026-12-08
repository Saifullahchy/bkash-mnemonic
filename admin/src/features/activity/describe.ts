import type { ActivityEntry } from "./api/activityApi";

/** Filter choices: the first part of an action. */
export const AREAS: { value: string; label: string }[] = [
  { value: "auth", label: "Sign-in and account" },
  { value: "team", label: "Team" },
  { value: "security", label: "Security rules" },
  { value: "campaigns", label: "Campaigns" },
  { value: "merchants", label: "Merchants" },
  { value: "homepage", label: "Homepage" },
  { value: "content", label: "Terms & content" },
  { value: "otp", label: "OTP SMS" },
  { value: "exports", label: "Exports" },
  { value: "participants", label: "Participants" },
];

/** Plain-language names for the actions people look for; the rest are built from the code. */
const ACTIONS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.logout_all": "Signed out everywhere",
  "auth.2fa": "Authenticator code",
  "auth.2fa_enabled": "Set up authenticator",
  "auth.backup_codes_regenerated": "Made new backup codes",
  "auth.password_changed": "Changed own password",
  "auth.new_ip": "Signed in from a new network",
  "auth.ip_changed": "Session used from another network",
  "team.create": "Added a team member",
  "team.update": "Changed a team member",
  "team.reset-password": "Reset a member's password",
  "team.reset-2fa": "Reset a member's authenticator",
  "team.sign-out": "Signed a member out",
  "security.ip_refused": "Address refused",
  "security.ip-rules.create": "Added an IP rule",
  "security.ip-rules.delete": "Removed an IP rule",
  "security.allowlist.update": "Switched the allowed list",
  "exports.download": "Downloaded an export",
};

const VERBS: Record<string, string> = { create: "Created", update: "Changed", delete: "Deleted" };

/** "campaigns.publish" -> "Campaigns: publish"; "homepage.images.delete" -> "Deleted homepage images". */
export function describeAction(action: string): string {
  const known = ACTIONS[action];
  if (known) return known;
  const parts = action.split(".").map((part) => part.replace(/[-_]/g, " "));
  const last = parts[parts.length - 1] ?? "";
  if (VERBS[last] && parts.length > 1) return `${VERBS[last]} ${parts.slice(0, -1).join(" ")}`;
  const [area = "", ...rest] = parts;
  const title = area.charAt(0).toUpperCase() + area.slice(1);
  return rest.length > 0 ? `${title}: ${rest.join(" ")}` : title;
}

/** Plain-language reasons for failures and notes. */
const REASONS: Record<string, string> = {
  UNKNOWN_EMAIL: "No account with this email",
  WRONG_PASSWORD: "Wrong password",
  ACCOUNT_LOCKED: "Account locked after too many attempts",
  ACCOUNT_DISABLED: "Account is switched off",
  WRONG_CODE: "Wrong code",
  CODE_ALREADY_USED: "Code was already used",
  BACKUP_CODE: "Used a backup code",
  FIRST_SIGN_IN_FROM_THIS_NETWORK: "First sign-in from this network",
  IP_BLOCKED: "Address is blocked",
  IP_NOT_ALLOWED: "Address is not on the allowed list",
};

export function describeReason(entry: ActivityEntry): string | null {
  const { reason } = entry;
  if (reason) {
    if (reason.startsWith("SESSION_STARTED_ON ")) {
      return `Session was started on ${reason.slice("SESSION_STARTED_ON ".length)}`;
    }
    return REASONS[reason] ?? reason.replace(/_/g, " ").toLowerCase();
  }
  if (entry.outcome === "failure") {
    if (entry.status === 403) return "Not allowed for this role";
    if (entry.status === 400) return "Rejected: invalid input";
    if (entry.status === 404) return "Not found";
    if (entry.status === 409) return "Refused: conflict";
    return `Failed (${entry.status})`;
  }
  return null;
}
