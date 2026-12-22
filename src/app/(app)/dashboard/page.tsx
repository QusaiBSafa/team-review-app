import type { Metadata } from "next";
import Link from "next/link";
import { CountRow } from "@/components/counts";
import { EntryList } from "@/components/entry-list";
import { PeriodPicker } from "@/components/period-picker";
import { TrendChart } from "@/components/trend-chart";
import { Avatar } from "@/components/ui";
import { AddFeedbackButton, AddMemberButton } from "@/components/workspace";
import { daysBetween, today } from "@/lib/dates";
import {
  getCounts,
  getEntries,
  getMembers,
  getTeamSummary,
  getTrend,
  parsePeriod,
  periodStart,
} from "@/lib/queries";

export const metadata: Metadata = { title: "Dashboard" };

const QUIET_DAYS = 14;

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const period = parsePeriod(await searchParams, 30);
  const from = periodStart(period.days);
  const [members, team, counts, trend, latest] = await Promise.all([
    getMembers(),
    getTeamSummary(from),
    getCounts({ from }),
    getTrend(period.days),
    getEntries({}, { limit: 5 }),
  ]);

  if (members.length === 0) {
    return (
      <div className="panel mx-auto mt-6 grid max-w-lg justify-items-center gap-3 px-6 py-14 text-center lg:mt-20">
        <h1 className="text-2xl font-semibold">Start with your team</h1>
        <p className="max-w-sm text-muted">
          Add the first person you lead. After that, writing feedback takes a few seconds.
        </p>
        <AddMemberButton className="btn btn-sun mt-3" />
      </div>
    );
  }

  // People who have waited longest come first, starting with those who have nothing at all.
  const quiet = team
    .map((m) => ({ ...m, days: m.lastOn ? daysBetween(m.lastOn, today()) : Infinity }))
    .filter((m) => m.days >= QUIET_DAYS)
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
  const total = counts.positive + counts.negative + counts.note;

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold sm:text-3xl">Dashboard</h1>
        <PeriodPicker current={period.days} href={(days) => `/dashboard?period=${days}`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
        <section className="panel p-5 sm:p-7" aria-labelledby="overview">
          <h2 id="overview" className="mb-5 font-semibold">Whole team, {period.long}</h2>
          <CountRow counts={counts} />
          <div className="mt-8">
            {total > 0 ? (
              <TrendChart buckets={trend} />
            ) : (
              <p className="rounded-xl bg-canvas px-5 py-10 text-center text-muted">
                No feedback in {period.long}. Add one, or choose a longer period.
              </p>
            )}
          </div>
        </section>

        <section className="panel p-5 sm:p-7" aria-labelledby="quiet">
          <h2 id="quiet" className="font-semibold">Due for feedback</h2>
          <p className="mt-1 text-sm text-muted">Nothing written in {QUIET_DAYS} days or more</p>
          {quiet.length === 0 ? (
            <p className="mt-6 rounded-xl bg-positive-soft px-4 py-3 text-sm font-medium text-positive-ink">
              Everyone has recent feedback.
            </p>
          ) : (
            <ul className="mt-3 max-h-88 divide-y divide-line overflow-y-auto">
              {quiet.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-3">
                  <Avatar name={m.name} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/team/${m.id}`} className="block truncate font-medium underline-offset-4 hover:underline">
                      <bdi>{m.name}</bdi>
                    </Link>
                    <p className="text-sm text-muted">
                      {m.lastOn ? `Last one ${m.days} days ago` : "Nothing yet"}
                    </p>
                  </div>
                  <AddFeedbackButton memberId={m.id} about={m.name} label="Add" className="btn btn-quiet px-3" />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel p-5 sm:p-7 lg:col-span-2" aria-labelledby="latest">
          <div className="flex items-center justify-between gap-4">
            <h2 id="latest" className="font-semibold">Latest feedback</h2>
            <Link href="/feedback" className="py-2 text-sm font-semibold underline underline-offset-4">See all</Link>
          </div>
          {latest.length > 0 ? (
            <EntryList entries={latest} />
          ) : (
            <p className="py-6 text-muted">Your notes will appear here.</p>
          )}
        </section>
      </div>
    </>
  );
}
