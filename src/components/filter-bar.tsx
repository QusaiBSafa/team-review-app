"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import type { Filters } from "@/lib/queries";
import { FEEDBACK_TYPES, TYPE_LABEL, type Member } from "@/lib/types";

function toQuery(values: Record<string, unknown>) {
  const params = new URLSearchParams();
  for (const key of ["q", "member", "type", "from", "to"]) {
    const value = values[key];
    if (typeof value === "string" && value.trim()) params.set(key, value.trim());
  }
  return params.toString();
}

const FORM_ID = "feedback-filters";

/** The filters on screen, as a query string, even while their results are still loading. */
export const shownFilters = () =>
  toQuery(Object.fromEntries(new FormData(document.getElementById(FORM_ID) as HTMLFormElement)));

function fill(form: HTMLFormElement, params: URLSearchParams) {
  for (const input of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]")) {
    input.value = params.get(input.name) ?? "";
  }
}

/** Keeps every filter in the URL, so a filtered list can be bookmarked and survives Back. */
export function FilterBar({ members, filters }: { members: Member[]; filters: Filters }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, startTransition] = useTransition();
  const active = Object.values(filters).some(Boolean);
  const current = toQuery({
    q: filters.search,
    member: filters.memberId,
    type: filters.type,
    from: filters.from,
    to: filters.to,
  });
  const applied = useRef(current);

  useEffect(() => () => clearTimeout(timer.current), []);

  // When the URL changes some other way, such as the menu link, show its filters.
  useEffect(() => {
    if (current === applied.current) return;
    applied.current = current;
    fill(form.current!, new URLSearchParams(current));
  }, [current]);

  function apply() {
    clearTimeout(timer.current);
    applied.current = toQuery(Object.fromEntries(new FormData(form.current!)));
    startTransition(() => router.replace(`/feedback?${applied.current}`, { scroll: false }));
  }

  return (
    <form
      ref={form}
      id={FORM_ID}
      aria-label="Filters"
      aria-busy={pending}
      className="panel grid grid-cols-2 gap-3 p-4 lg:grid-cols-[1.6fr_1.2fr_1fr_1fr_1fr_auto] lg:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <label className="col-span-2 grid gap-1.5 text-sm font-medium text-muted lg:col-span-1">
        Search
        <span className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <input
            name="q"
            type="search"
            dir="auto"
            defaultValue={filters.search}
            onChange={() => {
              clearTimeout(timer.current);
              timer.current = setTimeout(apply, 350);
            }}
            className="field pl-9"
          />
        </span>
      </label>
      <label className="grid gap-1.5 text-sm font-medium text-muted">
        Team member
        <select name="member" defaultValue={filters.memberId ?? ""} onChange={apply} className="field">
          <option value="">Everyone</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.name}{m.archived ? " (archived)" : ""}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium text-muted">
        Type
        <select name="type" defaultValue={filters.type ?? ""} onChange={apply} className="field">
          <option value="">All types</option>
          {FEEDBACK_TYPES.map((type) => (
            <option key={type} value={type}>{TYPE_LABEL[type]}</option>
          ))}
        </select>
      </label>
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5 text-sm font-medium text-muted">
        From
        <input name="from" type="date" defaultValue={filters.from} onChange={apply} className="field px-2.5" />
      </label>
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5 text-sm font-medium text-muted">
        To
        <input name="to" type="date" defaultValue={filters.to} onChange={apply} className="field px-2.5" />
      </label>
      <button
        type="button"
        disabled={!active}
        className="btn btn-quiet col-span-2 lg:col-span-1"
        onClick={() => {
          fill(form.current!, new URLSearchParams());
          apply();
        }}
      >
        Clear
      </button>
    </form>
  );
}
