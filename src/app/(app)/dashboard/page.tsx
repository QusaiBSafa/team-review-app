import type { Metadata } from "next";
import Link from "next/link";
import { CountRow } from "@/components/counts";
import { EntryList } from "@/components/entry-list";
import { JiraRefresh } from "@/components/jira/refresh";
import { PeopleTable, TicketTable, TotalsPanel, WarningsPanel } from "@/components/jira/sprint-panels";
import { SprintPicker } from "@/components/jira/sprint-picker";
import { PeriodPicker } from "@/components/period-picker";
import { TrendChart } from "@/components/trend-chart";
import { Avatar } from "@/components/ui";
import { AddFeedbackButton, AddMemberButton } from "@/components/workspace";
import { daysBetween, formatDay, today, toLocalISO } from "@/lib/dates";
import { getJira, getSprintReport, isStale, type Jira } from "@/lib/jira/queries";
import {
  getCounts,
  getEntries,
  getMembers,
  getTeamSummary,
  getTrend,
  parsePeriod,
  periodStart,
} from "@/lib/queries";
import type { Member } from "@/lib/types";

export const metadata: Metadata = { title: "Dashboard" };

const QUIET_DAYS = 14;

type Params = Awaited<PageProps<"/dashboard">["searchParams"]>;

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const [params, members, jira] = await Promise.all([searchParams, getMembers(), getJira()]);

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

  if (jira?.readyAt) return <SprintDashboard params={params} members={members} jira={jira} />;
  return <FeedbackDashboard params={params} jira={jira} />;
}

function ago(then: Date) {
  const minutes = Math.floor((Date.now() - then.getTime()) / 60_000);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  return `Updated ${formatDay(then.toISOString().slice(0, 10))}`;
}

/** One tab for the team and one per person, all for the same sprint. */
async function SprintDashboard({ params, members, jira }: { params: Params; members: Member[]; jira: Jira }) {
  const active = members.filter((m) => !m.archived);
  const report = await getSprintReport(jira, active, Number(params.sprint) || null);
  const person = active.find((m) => m.id === params.tab);
  const period = typeof params.period === "string" ? params.period : undefined;

  const href = (next: { tab?: string; sprint?: number }) => {
    const url = new URLSearchParams();
    const tab = "tab" in next ? next.tab : person?.id;
    const sprint = next.sprint ?? (params.sprint ? report?.sprint.id : undefined);
    if (tab) url.set("tab", tab);
    if (sprint) url.set("sprint", String(sprint));
    if (period) url.set("period", period);
    return url.size ? `/dashboard?${url}` : "/dashboard";
  };
  const openTab = (id: string) => href({ tab: id });
  const day = (at: Date) => formatDay(toLocalISO(at, jira.timeZone));
  const sprint = report?.sprint;
  const stats = person && report?.people.get(person.id);
  const title = sprint && `${sprint.name}${sprint.active ? " so far" : ""}`;
  const shared = { limit: jira.warnDays, site: jira.site };

  return (
    <>
      <div className="mb-4 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <h1 className="text-2xl font-semibold sm:text-3xl">Dashboard</h1>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <JiraRefresh
            stale={isStale(jira)}
            error={jira.syncError}
            label={jira.syncedAt ? ago(jira.syncedAt) : "Not updated yet"}
          />
          {report && (
            <SprintPicker
              current={report.sprint.id}
              options={report.sprints.map((s) => ({
                id: s.id,
                label: `${s.name}, ${s.active ? "active, " : ""}${day(s.startedAt)} to ${day(s.endsAt)}`,
                href: href({ sprint: s.id }),
              }))}
            />
          )}
        </div>
      </div>

      <nav aria-label="Dashboards" className="mb-5 flex gap-1 overflow-x-auto border-b border-muted/30 [scrollbar-width:none]">
        {[undefined, ...active].map((m) => {
          const late = m ? (report?.people.get(m.id)?.warnings.length ?? 0) : 0;
          return (
            <Link
              key={m?.id ?? "team"}
              href={href({ tab: m?.id })}
              scroll={false}
              aria-current={m?.id === person?.id ? "page" : undefined}
              className="flex min-h-12 shrink-0 items-center gap-2 border-b-3 border-transparent px-3.5 text-sm font-medium text-muted -outline-offset-2 hover:text-ink aria-[current=page]:border-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
            >
              <bdi>{m?.name ?? "Team"}</bdi>
              {late > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-negative-soft px-1.5 text-xs font-semibold text-negative-ink">
                  {late}<span className="sr-only"> {late === 1 ? "ticket" : "tickets"} taking too long</span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {person && (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div className="flex min-w-0 items-center gap-3.5">
              <Avatar name={person.name} className="size-13" />
              <div className="min-w-0">
                <h2 className="text-xl font-semibold wrap-anywhere"><bdi>{person.name}</bdi></h2>
                {person.role && <p className="text-sm text-muted"><bdi>{person.role}</bdi></p>}
              </div>
            </div>
            <Link href={`/team/${person.id}`} className="py-2.5 text-sm font-semibold underline underline-offset-4">See feedback history</Link>
          </div>
        )}

        {!report ? (
          <p className="panel px-5 py-10 text-center text-muted">
            {jira.syncedAt
              ? "This board has no sprint that has started yet."
              : jira.syncError
                ? "Nothing has been copied from Jira yet."
                : "Copying your sprints from Jira. The first time can take up to a minute."}
          </p>
        ) : person ? (
          stats ? (
            <>
              <TotalsPanel title={title!} totals={stats.totals} />
              <WarningsPanel {...shared} warnings={stats.warnings} timeZone={jira.timeZone} sprintStart={report.sprint.startedAt} />
              <TicketTable {...shared} tickets={stats.tickets} name={person.name.trim().split(/\s+/)[0]} />
            </>
          ) : (
            <p className="panel px-5 py-10 text-center text-muted">
              <bdi>{person.name}</bdi> isn&apos;t matched to a Jira account.{" "}
              <Link href="/jira" className="font-semibold text-ink underline underline-offset-4">Choose one on the Jira page</Link>
            </p>
          )
        ) : (
          <>
            <TotalsPanel title={`Whole team, ${title}`} totals={report.totals} />
            <WarningsPanel {...shared} warnings={report.warnings} timeZone={jira.timeZone} sprintStart={report.sprint.startedAt} href={openTab} />
            <PeopleTable members={active} report={report} limit={jira.warnDays} href={openTab} />
          </>
        )}
      </div>

      {!person && (
        <div className="mt-10">
          <FeedbackDashboard params={params} jira={jira} />
        </div>
      )}
    </>
  );
}

/** The feedback panels. They are the whole dashboard until Jira is connected. */
async function FeedbackDashboard({ params, jira }: { params: Params; jira: Jira | null }) {
  const period = parsePeriod(params, 30);
  const from = periodStart(period.days);
  const [team, counts, trend, latest] = await Promise.all([
    getTeamSummary(from),
    getCounts({ from }),
    getTrend(period.days),
    getEntries({}, { limit: 5 }),
  ]);
  const sprint = typeof params.sprint === "string" ? `&sprint=${encodeURIComponent(params.sprint)}` : "";

  // People who have waited longest come first, starting with those who have nothing at all.
  const quiet = team
    .map((m) => ({ ...m, days: m.lastOn ? daysBetween(m.lastOn, today()) : Infinity }))
    .filter((m) => m.days >= QUIET_DAYS)
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
  const total = counts.positive + counts.negative + counts.note;

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {jira?.readyAt ? (
          <h2 className="text-xl font-semibold">Feedback</h2>
        ) : (
          <h1 className="text-2xl font-semibold sm:text-3xl">Dashboard</h1>
        )}
        <PeriodPicker current={period.days} href={(days) => `/dashboard?period=${days}${sprint}`} />
      </div>
      {!jira?.readyAt && (
        <p className="mb-5 text-sm text-muted">
          <Link href="/jira" className="font-semibold text-ink underline underline-offset-4">
            {jira ? "Finish setting up Jira" : "Connect Jira"}
          </Link>{" "}
          to see each person&apos;s tickets and story points per sprint.
        </p>
      )}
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
