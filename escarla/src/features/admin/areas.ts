/** Where a member of staff can go, and what they need for it. Each page checks again for itself. */
export const areas = [
  {
    title: null,
    items: [
      { href: "/admin", label: "Today", permission: null },
      { href: "/admin/figures", label: "Figures", permission: "analytics.read" },
    ],
  },
  {
    title: "Safety",
    items: [
      { href: "/admin/cases", label: "Cases", permission: "reports.read" },
      { href: "/admin/messages", label: "Held messages", permission: "cases.manage" },
      { href: "/admin/photographs", label: "Photographs", permission: "cases.manage" },
      { href: "/admin/identity", label: "Identity checks", permission: "verification.read" },
      { href: "/admin/alerts", label: "Alerts", permission: "risk.read" },
      { href: "/admin/appeals", label: "Appeals", permission: "reports.read" },
    ],
  },
  {
    title: "Members",
    items: [
      { href: "/admin/members", label: "Members", permission: "members.read" },
      { href: "/admin/support", label: "Support", permission: "support.read" },
    ],
  },
  {
    title: "Business",
    items: [
      { href: "/admin/memberships", label: "Memberships", permission: "billing.read" },
      { href: "/admin/refunds", label: "Refunds", permission: "billing.read" },
      { href: "/admin/prices", label: "Prices and offers", permission: "pricing.manage" },
    ],
  },
  {
    title: "Running it",
    items: [
      { href: "/admin/staff", label: "Staff", permission: "staff.manage" },
      { href: "/admin/audit", label: "Audit log", permission: "audit.read" },
      { href: "/admin/retention", label: "Retention", permission: "retention.manage" },
      { href: "/admin/system", label: "System", permission: "system.read" },
    ],
  },
] as const;

export type Area = { title: string | null; items: { href: string; label: string }[] };

export const areasFor = (permissions: string[]): Area[] =>
  areas
    .map(({ title, items }) => ({
      title,
      items: items.filter(({ permission }) => !permission || permissions.includes(permission)).map(({ href, label }) => ({ href, label })),
    }))
    .filter(({ items }) => items.length > 0);
