/**
 * Everything that varies by market. To add a language: list it here, add messages/<locale>/ and a
 * set of legal documents, and the rest of the interface follows. See docs/INTERNATIONALISATION.md.
 */
export const locales = ["en", "es"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

export const isLocale = (value: unknown): value is Locale => (locales as readonly unknown[]).includes(value);

type LocaleDetails = {
  name: string;
  intl: string;
  openGraph: string;
  /** The hours at which people start saying good afternoon, and then good evening. */
  greetings: { afternoon: number; evening: number };
};
export const localeDetails: Record<Locale, LocaleDetails> = {
  en: { name: "English", intl: "en-GB", openGraph: "en_GB", greetings: { afternoon: 12, evening: 18 } },
  es: { name: "Español", intl: "es-ES", openGraph: "es_ES", greetings: { afternoon: 13, evening: 21 } },
};

export const currencies = ["GBP", "EUR"] as const;
export type Currency = (typeof currencies)[number];
export const isCurrency = (value: unknown): value is Currency =>
  (currencies as readonly unknown[]).includes(value);

/**
 * Regional rules the interface has to respect. The United Kingdom is the initial market; the
 * others are here so the structure is exercised, and stay closed until approved.
 */
export type Region = {
  currency: Currency;
  timeZone: string;
  /** Registration is possible only where legal and operational approval has been given. */
  open: boolean;
  distance: "miles" | "kilometres";
  /** Whom people can complain to about their personal data. The privacy policy names the one for each open market. */
  authority: { name: string; url: string };
  emergencyNumber: string;
};

export const regions = {
  GB: {
    currency: "GBP",
    timeZone: "Europe/London",
    open: true,
    distance: "miles",
    authority: { name: "Information Commissioner’s Office", url: "https://ico.org.uk/make-a-complaint/" },
    emergencyNumber: "999",
  },
  ES: {
    currency: "EUR",
    timeZone: "Europe/Madrid",
    open: false,
    distance: "kilometres",
    authority: { name: "Agencia Española de Protección de Datos", url: "https://www.aepd.es/" },
    emergencyNumber: "112",
  },
  IE: {
    currency: "EUR",
    timeZone: "Europe/Dublin",
    open: false,
    distance: "kilometres",
    authority: { name: "Data Protection Commission", url: "https://www.dataprotection.ie/" },
    emergencyNumber: "112",
  },
} as const satisfies Record<string, Region>;
export type RegionCode = keyof typeof regions;
export const homeRegion: RegionCode = "GB";
export const regionFor = (country: string | null | undefined): Region =>
  regions[(country ?? homeRegion) as RegionCode] ?? regions[homeRegion];
/** Whether people who live there may join. */
export const isOpen = (country: string): boolean => (regions as Record<string, Region>)[country]?.open ?? false;
