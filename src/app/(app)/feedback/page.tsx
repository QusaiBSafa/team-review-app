import type { Metadata } from "next";
import { CountLine } from "@/components/counts";
import { EntryList } from "@/components/entry-list";
import { ExportMenu } from "@/components/export-menu";
import { FilterBar } from "@/components/filter-bar";
import { Pagination } from "@/components/pagination";
import { getCounts, getEntries, getMembers, PAGE_SIZE, parseFilters } from "@/lib/queries";

export const metadata: Metadata = { title: "All feedback" };

export default async function FeedbackPage({ searchParams }: PageProps<"/feedback">) {
  const query = await searchParams;
  const filters = parseFilters(query);
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const [members, counts, entries] = await Promise.all([
    getMembers(),
    getCounts(filters),
    getEntries(filters, { offset: (page - 1) * PAGE_SIZE }),
  ]);
  const total = counts.positive + counts.negative + counts.note;
  const filtered = Object.values(filters).some(Boolean);

  const pageHref = (next: number) => {
    const url = new URLSearchParams();
    for (const key of ["q", "member", "type", "from", "to"]) {
      const value = query[key];
      if (typeof value === "string") url.set(key, value);
    }
    url.set("page", String(next));
    return `/feedback?${url}`;
  };

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold sm:text-3xl">All feedback</h1>
      <FilterBar members={members} filters={filters} />
      <section className="panel mt-5 p-5 sm:p-7" aria-label="Results">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold" role="status">{total} {total === 1 ? "entry" : "entries"}</p>
          <div className="max-sm:order-last max-sm:w-full sm:ml-auto">
            <CountLine counts={counts} />
          </div>
          <ExportMenu disabled={total === 0} />
        </div>
        {entries.length > 0 ? (
          <EntryList entries={entries} byMonth />
        ) : (
          <p className="rounded-xl bg-canvas px-5 py-10 text-center text-muted">
            {filtered ? "Nothing matches these filters." : "No feedback yet. Your notes will appear here."}
          </p>
        )}
        <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} href={pageHref} />
      </section>
    </>
  );
}
