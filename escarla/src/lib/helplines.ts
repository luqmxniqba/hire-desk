/**
 * Numbers people may ring on the worst day of their lives. Each was checked against the
 * organisation’s own pages or official listings in December 2026; check them again before launch
 * and every six months after that. Opening hours change, so only round-the-clock lines say so.
 */
export type Helpline = { key: string; name: string; phone?: string; url?: string; always?: boolean };

export const helplines = {
  GB: [
    { key: "emergency", name: "999", phone: "999", always: true },
    { key: "police", name: "101", phone: "101", always: true },
    { key: "domestic", name: "National Domestic Abuse Helpline", phone: "0808 2000 247", url: "https://www.nationaldahelpline.org.uk/", always: true },
    { key: "men", name: "Men’s Advice Line", phone: "0808 801 0327", url: "https://mensadviceline.org.uk/" },
    { key: "galop", name: "Galop", phone: "0800 999 5428", url: "https://galop.org.uk/" },
    { key: "rape", name: "Rape & Sexual Abuse Support Line", phone: "0808 500 2222", url: "https://247sexualabusesupport.org.uk/", always: true },
    { key: "stalking", name: "National Stalking Helpline", phone: "0808 802 0300", url: "https://www.suzylamplugh.org/" },
    { key: "images", name: "Revenge Porn Helpline", phone: "0345 6000 459", url: "https://revengepornhelpline.org.uk/" },
    { key: "stopncii", name: "StopNCII.org", url: "https://stopncii.org/" },
    { key: "slavery", name: "Modern Slavery & Exploitation Helpline", phone: "08000 121 700", url: "https://www.modernslaveryhelpline.org/", always: true },
    { key: "fraud", name: "Report Fraud", phone: "0300 123 2040", url: "https://www.reportfraud.police.uk/" },
    { key: "samaritans", name: "Samaritans", phone: "116 123", url: "https://www.samaritans.org/", always: true },
  ],
  ES: [
    { key: "emergency", name: "112", phone: "112", always: true },
    { key: "es016", name: "016", phone: "016", url: "https://violenciagenero.igualdad.gob.es/", always: true },
    { key: "es017", name: "017", phone: "017", url: "https://www.incibe.es/linea-de-ayuda-en-ciberseguridad" },
  ],
} as const satisfies Record<string, readonly Helpline[]>;
export type HelplineRegion = keyof typeof helplines;
