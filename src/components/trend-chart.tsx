"use client";

import { useState } from "react";
import type { Bucket } from "@/lib/types";

/** Positive feedback rises above the line, negative drops below it, on one shared scale. */
export function TrendChart({ buckets }: { buckets: Bucket[] }) {
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(1, ...buckets.flatMap((b) => [b.positive, b.negative]));
  const height = (value: number) => `${(value / peak) * 100}%`;
  const shown = active === null ? null : buckets[active];
  const middle = Math.floor((buckets.length - 1) / 2);

  return (
    <figure>
      <figcaption className="flex min-h-6 flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
        <span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-positive" /> Positive</span>
        <span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-negative" /> Negative</span>
      </figcaption>
      <div className="relative mt-4" onPointerLeave={() => setActive(null)}>
        <div aria-hidden className="flex h-44 items-stretch">
          {buckets.map((bucket, index) => (
            <div
              key={bucket.start}
              onPointerEnter={() => setActive(index)}
              onPointerDown={() => setActive(index)}
              className={`flex min-w-0 flex-1 flex-col items-center ${active === index ? "bg-canvas" : ""}`}
            >
              <div className="flex w-full flex-1 items-end justify-center border-b border-muted/50 px-px pb-px">
                <div className="w-full max-w-5 rounded-t bg-positive" style={{ height: height(bucket.positive) }} />
              </div>
              <div className="flex w-full flex-1 items-start justify-center px-px pt-px">
                <div className="w-full max-w-5 rounded-b bg-negative" style={{ height: height(bucket.negative) }} />
              </div>
            </div>
          ))}
        </div>
        {shown && active !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute -top-2 z-10 w-40 -translate-y-full rounded-xl bg-ink px-3.5 py-2.5 text-xs leading-5 text-white shadow-lift"
            style={{
              left: `clamp(0px, calc(${((active + 0.5) / buckets.length) * 100}% - 5rem), calc(100% - 10rem))`,
            }}
          >
            <p className="font-semibold">{shown.label}</p>
            <p>{shown.positive} positive, {shown.negative} negative</p>
            <p>{shown.note} {shown.note === 1 ? "note" : "notes"}</p>
          </div>
        )}
        <div aria-hidden className="mt-2 flex justify-between text-xs text-muted">
          <span>{buckets[0].label}</span>
          {buckets.length > 6 && <span>{buckets[middle].label}</span>}
          <span>{buckets[buckets.length - 1].label}</span>
        </div>
      </div>
      <table className="sr-only">
        <caption>Feedback over time</caption>
        <thead>
          <tr><th>Period</th><th>Positive</th><th>Negative</th><th>Notes</th></tr>
        </thead>
        <tbody>
          {buckets.map((b) => (
            <tr key={b.start}><th>{b.label}</th><td>{b.positive}</td><td>{b.negative}</td><td>{b.note}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
