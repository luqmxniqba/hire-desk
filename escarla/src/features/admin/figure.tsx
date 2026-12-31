import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { cn } from "@/lib/cn";
import { regionalFormat } from "@/i18n/format";
import { show, type Measure } from "./measure";

export type FigureProps = {
  label: string;
  value: number | null;
  before: number | null;
  /** What the comparison is with: "than the 30 days before". */
  than: string;
  measure: Measure;
  /** Whether a rise is good news. */
  rise: "good" | "bad" | "neither";
  trend?: (number | null)[];
};

const format = regionalFormat("en");

/** One headline number, which way it is going, and the shape of the last year. */
export function Figure({ label, value, before, than, measure, rise, trend = [] }: FigureProps) {
  const points = trend.filter((point): point is number => point !== null);
  const change = value === null || before === null || before === 0 ? null : measure === "percent" ? value - before : value / before - 1;
  const level = change === null || Math.abs(change) < 0.0005;
  const good = change !== null && !level && rise !== "neither" ? (change > 0) === (rise === "good") : null;
  const Arrow = level ? Minus : change! > 0 ? ArrowUp : ArrowDown;
  return (
    <div className="flex min-w-0 flex-col border-t border-line-strong pt-4">
      <p className="type-small text-muted">{label}</p>
      <p className="mt-1.5 text-[1.75rem] font-medium leading-tight tracking-tight">{show(value, measure)}</p>
      {change === null ? (
        <p className="type-caption mt-1 text-muted">Nothing to compare with yet</p>
      ) : (
        <p className="type-caption mt-1 flex items-center gap-1 text-muted">
          <Arrow aria-hidden strokeWidth={2} className={cn("size-3.5 shrink-0", good === true && "text-positive", good === false && "text-danger")} />
          <span>
            {level
              ? `The same as ${than}`
              : `${measure === "percent" ? `${format.number(Math.abs(change) * 100, { maximumFractionDigits: 1 })} points` : format.number(Math.abs(change), { style: "percent", maximumFractionDigits: 1 })} ${change > 0 ? "higher" : "lower"} than ${than}`}
          </span>
        </p>
      )}
      {points.length > 2 ? <Spark points={points} /> : null}
    </div>
  );
}

function Spark({ points }: { points: number[] }) {
  const high = Math.max(...points);
  const low = Math.min(...points, high * 0.6);
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${((index / (points.length - 1)) * 100).toFixed(1)} ${(100 - ((point - low) / (high - low || 1)) * 100).toFixed(1)}`).join("");
  return (
    <span aria-hidden className="relative mt-auto block h-9 pt-4">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-5 w-full overflow-visible">
        <path d={path} fill="none" stroke="var(--line-strong)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <span className="absolute -end-1 size-2 translate-y-1/2 rounded-full bg-chart-1" style={{ bottom: `${((points.at(-1)! - low) / (high - low || 1)) * 1.25}rem` }} />
    </span>
  );
}
