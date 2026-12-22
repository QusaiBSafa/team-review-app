import Link from "next/link";
import { PERIODS } from "@/lib/types";

export function PeriodPicker({ current, href }: { current: number; href: (days: number) => string }) {
  return (
    <nav aria-label="Period" className="flex rounded-xl border border-line bg-white p-1">
      {PERIODS.map(({ days, label }) => (
        <Link
          key={days}
          href={href(days)}
          scroll={false}
          aria-current={days === current ? "true" : undefined}
          className="flex min-h-9 flex-1 items-center justify-center rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-[current=true]:bg-ink aria-[current=true]:text-white"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
