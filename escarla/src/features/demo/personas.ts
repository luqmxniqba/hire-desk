/** Who a visitor can look around as. English only, like the rest of the demonstration tools. */
export const personas = [
  {
    key: "clara",
    name: "Clara",
    plan: "Elite",
    about: "Several connections, one conversation in full flow, and everything switched on: incognito, private notes and Places.",
  },
  {
    key: "theo",
    name: "Theo",
    plan: "Premium",
    about: "Sees who likes them, can add notes, and has a renewal coming up.",
  },
  {
    key: "imogen",
    name: "Imogen",
    plan: "Standard",
    about: "The free membership. Useful for seeing where the limits fall, and what is never limited.",
  },
] as const;

export const team = [
  { key: "staff-owner", name: "Morgan Ellis", role: "Owner", about: "Everything, including prices, staff and retention" },
  { key: "staff-safety", name: "Nadia Rahman", role: "Safety lead", about: "Cases, evidence, suspensions and appeals" },
  { key: "staff-moderator", name: "Tom Okafor", role: "Moderator", about: "Reports, photographs and warnings" },
  { key: "staff-support", name: "Inês Duarte", role: "Support", about: "Tickets and account questions" },
  { key: "staff-finance", name: "Callum Reid", role: "Finance", about: "Revenue, prices and refunds" },
  { key: "staff-analyst", name: "Hana Sato", role: "Analyst", about: "Totals only, and no member details" },
] as const;

export const simulated = [
  ["People", "Everyone is fictional. Their portraits were generated for this project and show nobody who exists."],
  ["Identity checks", "A page with buttons stands in for the specialist. Nothing is collected."],
  ["Payments", "No card is asked for and no money moves. Invoices, renewals and refunds are only records."],
  ["Email", "Nothing is sent. Messages appear in the mailbox below."],
  ["Administration figures", "Six months of sample totals, labelled as such."],
  ["Writing help", "Simple rules, unless an AI model has been connected."],
] as const;
