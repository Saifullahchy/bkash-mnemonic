export interface NavItem {
  href: string;
  label: string;
  /** Figma sidebar icon (20px), painted in the item's text colour. */
  icon: string;
  /** Shown to super admins only. */
  superAdminOnly?: boolean;
}

/** Sidebar menu, in design order (Figma "Admin / 02 Dashboard" sidebar). */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "/images/icons/nav-dash.svg" },
  { href: "/campaigns", label: "Campaigns", icon: "/images/icons/nav-mega.svg" },
  { href: "/leaderboard", label: "Leaderboard", icon: "/images/icons/nav-trophy.svg" },
  { href: "/participants", label: "Participants", icon: "/images/icons/nav-users.svg" },
  { href: "/homepage", label: "Homepage", icon: "/images/icons/nav-home.svg" },
  { href: "/terms", label: "Terms & Conditions", icon: "/images/icons/nav-file.svg" },
  { href: "/otp", label: "OTP SMS", icon: "/images/icons/act-phone.svg" },
  { href: "/export", label: "Export Data", icon: "/images/icons/nav-dl.svg" },
  { href: "/activity", label: "Activity Log", icon: "/images/icons/clock.svg" },
  { href: "/team", label: "Team", icon: "/images/icons/shield.svg", superAdminOnly: true },
  { href: "/security", label: "Security", icon: "/images/icons/lock.svg", superAdminOnly: true },
];

/** Breadcrumb trail for a path: "Admin › Campaigns › New campaign". */
export function breadcrumbsFor(pathname: string): string[] {
  const section = NAV_ITEMS.find((item) => pathname.startsWith(item.href));
  if (pathname.startsWith("/account")) return ["Admin", "Your account"];
  const trail = ["Admin", section?.label ?? "Dashboard"];
  if (pathname === "/campaigns/new") trail.push("New campaign");
  else if (/^\/campaigns\/[^/]+\/edit$/.test(pathname)) trail.push("Edit campaign");
  return trail;
}
