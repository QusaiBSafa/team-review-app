import { FEEDBACK_TYPES, type Counts } from "@/lib/types";
import { TypeMark } from "./ui";

const NAMES = {
  positive: ["positive", "positive"],
  negative: ["negative", "negative"],
  note: ["note", "notes"],
} as const;

/** The three totals as large figures. */
export function CountRow({ counts }: { counts: Counts }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4">
      {FEEDBACK_TYPES.map((type) => (
        <div key={type} className="flex flex-col-reverse">
          <dt className="mt-1.5 flex items-center gap-2 text-sm font-medium text-muted">
            <TypeMark type={type} className="size-4.5 rounded-md" />
            {NAMES[type][counts[type] === 1 ? 0 : 1]}
          </dt>
          <dd className="font-display text-4xl font-semibold">{counts[type]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The same totals in one line, for cards. */
export function CountLine({ counts }: { counts: Counts }) {
  return (
    <ul className="flex gap-4 text-sm font-semibold tabular-nums">
      {FEEDBACK_TYPES.map((type) => (
        <li key={type} className="flex items-center gap-1.5">
          <TypeMark type={type} className="size-5 rounded-md" />
          {counts[type]}
          <span className="sr-only">{NAMES[type][counts[type] === 1 ? 0 : 1]}</span>
        </li>
      ))}
    </ul>
  );
}
