import { Equal, Minus, Plus } from "lucide-react";
import type { FeedbackType } from "@/lib/types";

export const TYPE_STYLE = {
  positive: { icon: Plus, solid: "bg-positive", soft: "bg-positive-soft text-positive-ink" },
  negative: { icon: Minus, solid: "bg-negative", soft: "bg-negative-soft text-negative-ink" },
  note: { icon: Equal, solid: "bg-note", soft: "bg-note-soft text-note-ink" },
} as const;

export function TypeMark({ type, className = "size-7" }: { type: FeedbackType; className?: string }) {
  const { icon: Icon, solid } = TYPE_STYLE[type];
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-lg text-white ${solid} ${className}`}
    >
      <Icon className="size-[62%]" strokeWidth={3} />
    </span>
  );
}

export function Avatar({ name, className = "size-10 text-sm" }: { name: string; className?: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""]
    .map((word) => Array.from(word)[0] ?? "")
    .join("");
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-ink font-display font-medium text-sun uppercase ${className}`}
    >
      {initials}
    </span>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 font-display text-lg font-semibold ${className}`}>
      <svg viewBox="0 0 20 21" className="h-5" aria-hidden>
        <g fill="var(--color-sun)">
          <rect y="4" width="5" height="7" rx="1.5" />
          <rect x="7.5" width="5" height="11" rx="1.5" />
          <rect x="15" y="6" width="5" height="5" rx="1.5" />
        </g>
        <g fill="currentColor">
          <rect y="13" width="5" height="4" rx="1.5" />
          <rect x="7.5" y="13" width="5" height="3" rx="1.5" />
          <rect x="15" y="13" width="5" height="8" rx="1.5" />
        </g>
      </svg>
      Team Review
    </span>
  );
}

export function FormError({ children }: { children: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-negative-soft px-4 py-3 text-sm font-medium text-negative-ink">
      {children}
    </p>
  );
}
