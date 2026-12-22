import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CountRow } from "@/components/counts";
import { EntryList } from "@/components/entry-list";
import { MemberActions } from "@/components/member-actions";
import { Pagination } from "@/components/pagination";
import { PeriodPicker } from "@/components/period-picker";
import { TrendChart } from "@/components/trend-chart";
import { Avatar } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import {
  getCounts,
  getEntries,
  getMember,
  getTrend,
  PAGE_SIZE,
  parseFilters,
  parsePeriod,
  periodStart,
} from "@/lib/queries";
import { FEEDBACK_TYPES, TYPE_LABEL } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/team/[id]">): Promise<Metadata> {
  return { title: (await getMember((await params).id))?.name };
}

export default async function MemberPage({ params, searchParams }: PageProps<"/team/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await getMember(id);
  if (!member) notFound();

  const period = parsePeriod(query, 90);
  const { type } = parseFilters(query);
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const filters = { memberId: id, from: periodStart(period.days) };
  const [counts, trend, entries] = await Promise.all([
    getCounts(filters),
    getTrend(period.days, id),
    getEntries({ ...filters, type }, { offset: (page - 1) * PAGE_SIZE }),
  ]);
  const total = counts.positive + counts.negative + counts.note;
  const pages = Math.ceil((type ? counts[type] : total) / PAGE_SIZE);

  const href = (next: { days?: number; type?: string; page?: number }) => {
    const url = new URLSearchParams({ period: String(next.days ?? period.days) });
    const nextType = "type" in next ? next.type : type;
    if (nextType) url.set("type", nextType);
    if (next.page && next.page > 1) url.set("page", String(next.page));
    return `/team/${id}?${url}`;
  };

  return (
    <>
      <Link href="/team" className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Team
      </Link>
      <div className="mb-6 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={member.name} className="size-16 text-xl" />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold wrap-anywhere sm:text-3xl"><bdi>{member.name}</bdi></h1>
            <p className="mt-1 text-sm text-muted">
              {[
                member.role,
                member.startDate && `Since ${formatDate(member.startDate)}`,
                member.archived && "Archived",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <MemberActions member={member} />
      </div>

      <section className="panel mb-5 p-5 sm:p-7" aria-labelledby="summary">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="summary" className="font-semibold">In {period.long}</h2>
          <PeriodPicker current={period.days} href={(days) => href({ days })} />
        </div>
        <CountRow counts={counts} />
        {total > 0 && <div className="mt-8"><TrendChart buckets={trend} /></div>}
      </section>

      <section className="panel p-5 sm:p-7" aria-labelledby="history">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="history" className="font-semibold">Feedback history</h2>
          <nav aria-label="Type" className="flex flex-wrap gap-1.5">
            {[undefined, ...FEEDBACK_TYPES].map((value) => (
              <Link
                key={value ?? "all"}
                href={href({ type: value })}
                scroll={false}
                aria-current={value === type ? "true" : undefined}
                className="flex min-h-10 items-center rounded-full border border-line px-3.5 text-sm font-medium hover:border-muted aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:text-white"
              >
                {value ? TYPE_LABEL[value] : "All"}
              </Link>
            ))}
          </nav>
        </div>
        {entries.length > 0 ? (
          <EntryList entries={entries} showMember={false} byMonth />
        ) : (
          <p className="rounded-xl bg-canvas px-5 py-10 text-center text-muted">
            {total > 0 ? "Nothing of this type in the period." : `No feedback in ${period.long}.`}
          </p>
        )}
        <Pagination page={page} pages={pages} href={(next) => href({ page: next })} />
      </section>
    </>
  );
}
