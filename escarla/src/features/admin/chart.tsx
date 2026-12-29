"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import { regionalFormat } from "@/i18n/format";
import { show, type Measure, type Series } from "./measure";

/**
 * One chart, two forms. Values share one axis that starts at zero, the pointer or the arrow keys
 * read any position, and the same numbers are always there as a table.
 */

const format = regionalFormat("en");

const dayLabel = (iso: string, long: boolean) => format.dateTime(new Date(`${iso}T12:00:00Z`), long ? { weekday: "short", day: "numeric", month: "long" } : { day: "numeric", month: "short" });
const monthLabel = (iso: string, long: boolean) => format.dateTime(new Date(`${iso}T12:00:00Z`), long ? { month: "long", year: "numeric" } : { month: "short" });

/** Four or five round steps from zero to just above the highest value. */
function scale(highest: number): { top: number; ticks: number[] } {
  if (highest <= 0) return { top: 1, ticks: [0, 1] };
  const rough = highest / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => unit >= rough - 1e-9)!;
  const steps = Math.ceil(highest / step - 1e-9);
  return { top: steps * step, ticks: Array.from({ length: steps + 1 }, (_, index) => index * step) };
}

const colours = ["var(--chart-1)", "var(--chart-2)"] as const;

export function Chart({
  title, note, labels, period, series, measure, form = "line", target,
}: {
  title: string;
  note?: string;
  /** ISO dates, one for each value. */
  labels: string[];
  period: "day" | "month";
  series: Series[];
  measure: Measure;
  form?: "line" | "columns";
  target?: { name: string; value: number };
}) {
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const [spoken, setSpoken] = useState("");
  const label = period === "day" ? dayLabel : monthLabel;
  const last = labels.length - 1;
  const every = series.flatMap(({ values }) => values).filter((value): value is number => value !== null);
  const { top, ticks } = scale(Math.max(...every, target?.value ?? 0));

  const across = (index: number) => (form === "columns" ? ((index + 0.5) / labels.length) * 100 : last === 0 ? 50 : (index / last) * 100);
  const up = (value: number) => (value / top) * 100;

  const read = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    setAt(Math.max(0, Math.min(last, form === "columns" ? Math.floor(share * labels.length) : Math.round(share * last))));
  };
  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    const from = at ?? last;
    const next = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: last }[event.key];
    if (event.key === "Escape") setAt(null);
    if (next === undefined) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(last, next));
    setAt(index);
    setSpoken(`${label(labels[index]!, true)}: ${series.map(({ name, values }) => `${name} ${show(values[index] ?? null, measure)}`).join(", ")}`);
  };

  // Five or six dates along the bottom, always including both ends.
  const marks = Array.from({ length: Math.min(6, labels.length) }, (_, index, list = Math.min(6, labels.length)) => Math.round((index / Math.max(1, list - 1)) * last));
  const shown = form === "columns" ? labels.map((_, index) => index) : [...new Set(marks)];

  return (
    <figure className="min-w-0" aria-labelledby={id}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <span>
          <span id={id} className="font-medium">{title}</span>
          {note ? <span className="type-small block text-muted">{note}</span> : null}
        </span>
        {series.length > 1 ? (
          <span className="type-small flex gap-5 text-ink-soft">
            {series.map(({ name }, index) => (
              <span key={name} className="flex items-center gap-2">
                <span aria-hidden className="h-0.5 w-4" style={{ background: colours[index] }} />
                {name}
              </span>
            ))}
          </span>
        ) : null}
      </figcaption>

      <div className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
        <div aria-hidden className="type-caption figures-tabular relative h-44 text-end text-muted">
          {/* Sets the column's width to the widest label. */}
          <span className="invisible block h-0">{ticks.map((tick) => show(tick, measure, true)).reduce((a, b) => (b.length > a.length ? b : a))}</span>
          {ticks.map((tick) => (
            <span key={tick} className="absolute end-0 translate-y-1/2" style={{ bottom: `${up(tick)}%` }}>
              {show(tick, measure, true)}
            </span>
          ))}
        </div>

        <div
          role="group"
          tabIndex={0}
          aria-label={`${title}. Use the left and right arrow keys to read each ${period}.`}
          onPointerMove={read}
          onPointerDown={read}
          onPointerLeave={() => setAt(null)}
          onBlur={() => setAt(null)}
          onKeyDown={step}
          className="relative h-44 touch-pan-y"
        >
          {ticks.map((tick) => (
            <span key={tick} aria-hidden className={cn("absolute inset-x-0 h-px", tick === 0 ? "bg-line-strong" : "bg-line")} style={{ bottom: `${up(tick)}%` }} />
          ))}

          {form === "columns" ? (
            <div aria-hidden className="absolute inset-0 flex items-end">
              {labels.map((iso, index) => (
                <span key={iso} className="flex h-full flex-1 items-end justify-center gap-0.5 px-px">
                  {series.map(({ name, values }, which) => (
                    <span
                      key={name}
                      className={cn("w-full max-w-6 rounded-t-[4px] transition-opacity duration-150", at !== null && at !== index && "opacity-45")}
                      style={{ height: `${up(values[index] ?? 0)}%`, background: colours[which] }}
                    />
                  ))}
                </span>
              ))}
            </div>
          ) : (
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              {series.length === 1 ? <path d={area(series[0]!.values, across, up)} fill={colours[0]} fillOpacity={0.09} /> : null}
              {series.map(({ name, values }, index) => (
                <path key={name} d={line(values, across, up)} fill="none" stroke={colours[index]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          )}

          {target ? (
            <span aria-hidden className="absolute inset-x-0 border-t-[1.5px] border-dashed border-muted" style={{ bottom: `${up(target.value)}%` }}>
              <span className="type-caption absolute bottom-1 end-0 bg-canvas ps-1 text-muted">
                {target.name}, {show(target.value, measure, true)}
              </span>
            </span>
          ) : null}

          {form === "line"
            ? series.map(({ name, values }, index) => {
                const point = at ?? last;
                const value = values[point];
                return value === null || value === undefined ? null : (
                  <span
                    key={name}
                    aria-hidden
                    className="absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-canvas"
                    style={{ left: `${across(point)}%`, bottom: `${up(value)}%`, background: colours[index] }}
                  />
                );
              })
            : null}

          {at === null ? null : (
            <>
              {form === "line" ? <span aria-hidden className="absolute inset-y-0 w-px bg-ink/40" style={{ left: `${across(at)}%` }} /> : null}
              <div
                aria-hidden
                className={cn("pointer-events-none absolute -top-3 z-10 min-w-36 bg-raised px-3 py-2 shadow-float", across(at) < 50 ? "ms-3" : "-ms-3 -translate-x-full")}
                style={{ left: `${across(at)}%` }}
              >
                <p className="type-caption whitespace-nowrap text-muted">{label(labels[at]!, true)}</p>
                {series.map(({ name, values }, index) => (
                  <p key={name} className="type-small flex items-center gap-2 whitespace-nowrap">
                    <span className="h-0.5 w-3" style={{ background: colours[index] }} />
                    <span className="font-medium text-ink">{show(values[at] ?? null, measure)}</span>
                    {series.length > 1 ? <span className="text-muted">{name}</span> : null}
                  </p>
                ))}
              </div>
            </>
          )}
        </div>

        <span />
        <div aria-hidden className="type-caption relative h-6 text-muted">
          {shown.map((index, position) => (
            <span
              key={index}
              className={cn(
                "absolute top-2 whitespace-nowrap",
                form === "columns" || (index > 0 && index < last) ? "-translate-x-1/2" : index === last ? "-translate-x-full" : "",
                // Every other label gives way where there isn't room for all of them.
                (form === "columns" ? (last - position) % 2 === 1 : position % 2 === 1 && position < shown.length - 1) && "max-sm:hidden",
              )}
              style={{ left: `${across(index)}%` }}
            >
              {label(labels[index]!, false)}
            </span>
          ))}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {spoken}
      </p>
      <details className="mt-3">
        <summary className="type-caption w-fit cursor-pointer text-muted underline decoration-ink/25 underline-offset-4 hover:text-ink">Show as a table</summary>
        <div role="region" aria-label={`${title}, as a table`} tabIndex={0} className="mt-3 max-h-72 overflow-auto border-y border-line">
          <table className="type-small w-full">
            <thead className="sticky top-0 bg-canvas">
              <tr>
                <th scope="col" className="py-2 text-start font-medium text-muted">{period === "day" ? "Day" : "Month"}</th>
                {series.map(({ name }) => (
                  <th key={name} scope="col" className="py-2 text-end font-medium text-muted">{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((iso, index) => (
                <tr key={iso} className="border-t border-line">
                  <th scope="row" className="py-1.5 text-start font-normal">{label(iso, true)}</th>
                  {series.map(({ name, values }) => (
                    <td key={name} className="figures-tabular py-1.5 text-end">{show(values[index] ?? null, measure)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** The line, closed down to the axis below its first and last figures. */
function area(values: (number | null)[], across: (index: number) => number, up: (value: number) => number): string {
  const first = values.findIndex((value) => value !== null);
  if (first === -1) return "";
  const final = values.findLastIndex((value) => value !== null);
  return `${line(values, across, up)}L${across(final).toFixed(2)} 100L${across(first).toFixed(2)} 100Z`;
}

/** Breaks where there is no figure, so a gap is never drawn as a zero. */
function line(values: (number | null)[], across: (index: number) => number, up: (value: number) => number): string {
  let pen = "M";
  return values
    .map((value, index) => {
      if (value === null) {
        pen = "M";
        return "";
      }
      const point = `${pen}${across(index).toFixed(2)} ${(100 - up(value)).toFixed(2)}`;
      pen = "L";
      return point;
    })
    .join("");
}
