/**
 * Facts the legal documents need and nobody has supplied yet. Fill each one in before launch: a
 * missing value shows on the page as a highlighted gap, so it cannot slip through unnoticed.
 */
export const company: Record<CompanyFact, string | null> = {
  company: null,
  company_number: null,
  address: null,
  ico_number: null,
  privacy_email: null,
  legal_email: null,
  data_region: null,
  verification_provider: null,
  payment_provider: null,
};

export const companyFacts = [
  "company",
  "company_number",
  "address",
  "ico_number",
  "privacy_email",
  "legal_email",
  "data_region",
  "verification_provider",
  "payment_provider",
] as const;
export type CompanyFact = (typeof companyFacts)[number];
