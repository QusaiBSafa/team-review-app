"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function SprintPicker({
  current,
  options,
}: {
  current: number;
  options: { id: number; label: string; href: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm font-medium" aria-busy={pending}>
      Sprint
      <select
        key={current}
        defaultValue={current}
        onChange={(event) => {
          const { href } = options.find((o) => String(o.id) === event.target.value)!;
          startTransition(() => router.push(href, { scroll: false }));
        }}
        className="field min-w-0 font-semibold sm:w-auto"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}
