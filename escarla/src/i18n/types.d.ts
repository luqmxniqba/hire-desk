import type app from "../../messages/en/app.json";
import type auth from "../../messages/en/auth.json";
import type billing from "../../messages/en/billing.json";
import type common from "../../messages/en/common.json";
import type connections from "../../messages/en/connections.json";
import type discover from "../../messages/en/discover.json";
import type email from "../../messages/en/email.json";
import type errors from "../../messages/en/errors.json";
import type home from "../../messages/en/home.json";
import type membership from "../../messages/en/membership.json";
import type messages from "../../messages/en/messages.json";
import type onboarding from "../../messages/en/onboarding.json";
import type profile from "../../messages/en/profile.json";
import type safety from "../../messages/en/safety.json";
import type settings from "../../messages/en/settings.json";
import type site from "../../messages/en/site.json";
import type support from "../../messages/en/support.json";
import type vocabulary from "../../messages/en/vocabulary.json";
import type { Locale } from "./config";
import type { formats } from "./formats";

/** English is the reference. A key that is not there does not compile, and a test keeps Spanish in step. */
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: {
      app: typeof app;
      auth: typeof auth;
      billing: typeof billing;
      common: typeof common;
      connections: typeof connections;
      discover: typeof discover;
      email: typeof email;
      errors: typeof errors;
      home: typeof home;
      membership: typeof membership;
      messages: typeof messages;
      onboarding: typeof onboarding;
      profile: typeof profile;
      safety: typeof safety;
      settings: typeof settings;
      site: typeof site;
      support: typeof support;
      vocabulary: typeof vocabulary;
    };
    Formats: typeof formats;
  }
}
