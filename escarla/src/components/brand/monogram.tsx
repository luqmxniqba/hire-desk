import { cn } from "@/lib/cn";

/** An italic E held in a portrait frame: a letter, and a likeness waiting to be introduced. */
export function Monogram({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 80" aria-hidden className={cn("h-10 w-auto", className)}>
      <rect x="0.5" y="0.5" width="63" height="79" fill="none" stroke="currentColor" />
      <g transform="translate(18.6 53.6) scale(0.0382)" fill="currentColor">
        <path d="M-22 0 -20 -10H-4Q27 -10 50 -20Q72 -31 80 -69L202 -639Q204 -646 204 -652Q205 -659 205 -664Q205 -690 188 -697Q171 -704 145 -704H127L129 -714H600L568 -547H558Q560 -555 562 -568Q563 -581 564 -595Q566 -609 566 -618Q566 -643 561 -662Q556 -681 540 -692Q525 -704 494 -704H312L243 -379H466L464 -368H241L165 -10H371Q399 -10 418 -18Q438 -25 452 -40Q466 -54 476 -74Q486 -94 494 -120L508 -167H519L478 0Z" />
      </g>
    </svg>
  );
}
