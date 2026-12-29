/**
 * Messages are split by area of the product. A layout sends the browser only the namespaces its
 * client components use; server components can read all of them.
 */
export const namespaces = [
  "common",
  "vocabulary",
  "errors",
  "site",
  "home",
  "membership",
  "safety",
  "auth",
  "onboarding",
  "app",
  "discover",
  "profile",
  "connections",
  "messages",
  "settings",
  "billing",
  "support",
  "email",
] as const;
export type Namespace = (typeof namespaces)[number];
