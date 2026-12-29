/**
 * The fixed vocabulary members choose from. Labels live in messages/<locale>/vocabulary.json;
 * these keys are what the database stores. Free text is kept to the places where it matters.
 *
 * There is deliberately nothing here about income, allowances, budgets or expectations.
 */

export const genders = ["woman", "man", "non_binary", "self_described"] as const;
export type Gender = (typeof genders)[number];

export const intentions = [
  "lasting_partnership",
  "companionship",
  "shared_adventures",
  "friendship_first",
  "open_to_see",
] as const;
export type Intention = (typeof intentions)[number];

export const paces = ["unhurried", "steady", "spontaneous"] as const;
export type Pace = (typeof paces)[number];

export const tones = ["ivory", "obsidian", "burgundy"] as const;
export type Tone = (typeof tones)[number];
export const toneSurface: Record<Tone, "paper" | "ink" | "wine"> = {
  ivory: "paper",
  obsidian: "ink",
  burgundy: "wine",
};

export const interestCategories = {
  culture: [
    "contemporary_art", "architecture", "theatre", "opera", "ballet", "cinema", "literature", "photography",
    "live_music", "jazz", "museums", "design", "fashion", "antiques",
  ],
  table: ["fine_dining", "cooking", "wine", "cocktails", "coffee", "baking", "markets"],
  travel: ["slow_travel", "city_breaks", "rail_journeys", "islands", "road_trips", "mountains"],
  outdoors: ["sailing", "hiking", "skiing", "riding", "gardens", "wild_swimming", "cycling", "golf", "tennis"],
  movement: ["yoga", "pilates", "running", "strength", "dance", "climbing"],
  mind: [
    "entrepreneurship", "philanthropy", "philosophy", "history", "science", "technology", "economics", "languages",
    "meditation",
  ],
  home: ["interiors", "dogs", "cats", "vinyl", "ceramics", "classic_cars", "board_games"],
} as const;
export type InterestCategory = keyof typeof interestCategories;
export type Interest = (typeof interestCategories)[InterestCategory][number];
export const interests = Object.values(interestCategories).flat() as readonly Interest[];

/** ISO 639-1 codes. Names come from Intl.DisplayNames, so they need no translation. */
export const spokenLanguages = [
  "en", "es", "fr", "it", "de", "pt", "nl", "pl", "ro", "el", "sv", "da", "no", "fi", "cy", "ga", "gd", "ca", "eu",
  "ar", "fa", "tr", "he", "ru", "uk", "hi", "ur", "pa", "bn", "gu", "ta", "zh", "yue", "ja", "ko", "vi", "th", "ms",
  "tl", "yo", "ig", "sw", "so", "am", "bfi",
] as const;
export type SpokenLanguage = (typeof spokenLanguages)[number];

export const lifestyleOptions = {
  rhythm: ["early", "late", "varies"],
  travel: ["often", "sometimes", "rarely"],
  drinks: ["yes", "socially", "no"],
  smokes: ["no", "sometimes", "yes"],
  family: ["have_children", "want_children", "no_children", "open"],
} as const;
export type LifestyleKey = keyof typeof lifestyleOptions;
export const lifestyleKeys = Object.keys(lifestyleOptions) as LifestyleKey[];
export type Lifestyle = { [K in LifestyleKey]?: (typeof lifestyleOptions)[K][number] };

export const prompts = [
  "a_perfect_evening",
  "im_drawn_to",
  "lately_learning",
  "a_place_i_return_to",
  "i_make_time_for",
  "ask_me_about",
  "the_table_i_book",
  "an_opinion_i_hold",
] as const;
export type Prompt = (typeof prompts)[number];

/** Why a photograph wasn't approved. Reviewers choose one; the member reads it in their own language. */
export const photoRefusals = ["unclear", "someone_else", "revealing", "details", "children", "copied"] as const;
export type PhotoRefusal = (typeof photoRefusals)[number];
export const asPhotoRefusal = (value: string | null): PhotoRefusal | null => photoRefusals.find((reason) => reason === value) ?? null;

export const audiences = ["everyone", "connections", "hidden"] as const;
export type Audience = (typeof audiences)[number];
export const audienceFields = ["occupation", "intentions", "interests", "languages", "lifestyle", "prompts"] as const;
export type AudienceField = (typeof audienceFields)[number];

/** Days after which somebody's messages delete themselves, if they choose. */
export const messageRetention = [30, 90, 180, 365] as const;

export const locationPrecisions = ["area", "region", "country"] as const;
export type LocationPrecision = (typeof locationPrecisions)[number];

/** Gravest first, so nobody in danger has to scroll. */
export const reportCategories = [
  "immediate_danger",
  "underage",
  "coercion_or_trafficking",
  "intimate_image_abuse",
  "soliciting_payment",
  "scam_or_fraud",
  "unwanted_images",
  "harassment",
  "hate",
  "impersonation",
  "stolen_photographs",
  "other",
] as const;
export type ReportCategory = (typeof reportCategories)[number];
export const emergencyCategories: readonly ReportCategory[] = [
  "immediate_danger",
  "underage",
  "coercion_or_trafficking",
];

export const supportTopics = ["account", "membership", "verification", "safety", "privacy", "other"] as const;
export type SupportTopic = (typeof supportTopics)[number];

export const plans = ["standard", "premium", "elite"] as const;
export type Plan = (typeof plans)[number];
export const billingIntervals = ["month", "year"] as const;
export type BillingInterval = (typeof billingIntervals)[number];

export type Entitlements = {
  daily_likes: number;
  daily_introductions: number | null;
  photo_limit: number;
  prompt_limit: number;
  advanced_filters: boolean;
  see_incoming_likes: boolean;
  like_notes: boolean;
  translation: boolean;
  profile_tones: boolean;
  message_expiry: boolean;
  incognito: boolean;
  private_notes: boolean;
  places: boolean;
  priority_support: boolean;
};

export const limits = {
  minimumAge: 18,
  displayName: { min: 2, max: 32 },
  headline: 90,
  introduction: 900,
  occupation: 60,
  prompt: 280,
  photoDescription: 160,
  likeNote: 240,
  privateNote: 1000,
  message: 2000,
  reportDetails: 2000,
  interests: 12,
  languages: 8,
  intentions: 3,
  /** The most is counted in bytes, and is as long as the live sign-in service can check. */
  password: { min: 12, max: 72 },
} as const;
