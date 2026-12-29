/**
 * The first part of every address that only makes sense signed in. Search engines are told to stay
 * out, and visitors without a session are sent to sign in before anything is rendered.
 */
export const memberAreas = [
  "home",
  "discover",
  "members",
  "connections",
  "messages",
  "notifications",
  "profile",
  "settings",
  "support",
  "places",
  "welcome",
  "account",
] as const;
