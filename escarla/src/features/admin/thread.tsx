import { cn } from "@/lib/cn";
import type { ActorKind } from "@/server/db/types.generated";
import { moment } from "./words";

export type Line = { id: string | number; author_kind: ActorKind; author_id: string | null; body: string; created_at: Date | string };

/** What was said, oldest first, with the colleague's own name on each reply. The member only ever sees "Escarla". */
export function Thread({ lines, writer, team }: { lines: Line[]; writer: string; team: Map<string, string> }) {
  return (
    <ol className="grid gap-8">
      {lines.map((line) => (
        <li key={line.id} className={cn("border-s-2 ps-5", line.author_kind === "staff" ? "border-ornament" : "border-line")}>
          <p className="type-small text-muted">
            <span className="font-medium text-ink">{line.author_kind === "staff" ? (line.author_id ? (team.get(line.author_id) ?? "A former colleague") : "Escarla") : writer}</span>
            <span className="ms-3">{moment(line.created_at)}</span>
          </p>
          <p className="mt-1.5 max-w-prose whitespace-pre-line [overflow-wrap:anywhere]">{line.body}</p>
        </li>
      ))}
    </ol>
  );
}
