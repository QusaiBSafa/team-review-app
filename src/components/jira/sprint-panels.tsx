import { ArrowRight, Check, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatDay, toLocalISO } from "@/lib/dates";
import type { SprintReport } from "@/lib/jira/queries";
import type { Meaning, TicketRow, Totals } from "@/lib/jira/stats";
import type { Member } from "@/lib/types";

const plural = (count: number, one: string, many = `${one}s`) => (count === 1 ? one : many);
const number = (value: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(value);
const days = (value: number) => {
  const shown = value > 0 && value < 0.05 ? "Under 0.1" : value.toFixed(1);
  return `${shown} ${shown === "1.0" ? "day" : "days"}`;
};

function logged(seconds: number) {
  if (!seconds) return "None";
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours}h`, minutes % 60 && `${minutes % 60}m`].filter(Boolean).join(" ") || "1m";
}

function Pair({ label, icon, tickets, points }: { label: string; icon: ReactNode; tickets: number; points: number }) {
  return (
    <div className="min-w-55 flex-1">
      <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">{icon} {label}</h3>
      <dl className="mt-3 flex gap-10">
        {([[tickets, plural(tickets, "ticket")], [points, plural(points, "story point")]] as const).map(([value, name]) => (
          <div key={name} className="flex flex-col-reverse">
            <dt className="mt-1 text-sm text-muted">{name}</dt>
            <dd className="font-display text-4xl font-semibold">{number(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const mark = "grid size-5 place-items-center rounded-md text-white";

export function TotalsPanel({ title, totals, children }: { title: string; totals: Totals; children?: ReactNode }) {
  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="totals">
      <h2 id="totals" className="mb-5 font-semibold"><bdi>{title}</bdi></h2>
      <div className="flex flex-wrap gap-x-10 gap-y-7">
        <Pair
          label="Done"
          tickets={totals.done}
          points={totals.donePoints}
          icon={<span aria-hidden className={`${mark} bg-positive`}><Check className="size-3.5" strokeWidth={3} /></span>}
        />
        <Pair
          label="Moved to QA"
          tickets={totals.qa}
          points={totals.qaPoints}
          icon={<span aria-hidden className={`${mark} bg-qa`}><ArrowRight className="size-3.5" strokeWidth={3} /></span>}
        />
      </div>
      {totals.noPoints > 0 && (
        <p className="mt-4 text-sm text-muted">
          {totals.noPoints} of these {plural(totals.noPoints, "tickets has", "tickets have")} no story points in Jira.
        </p>
      )}
      {children}
    </section>
  );
}

function TicketLink({ site, ticket, children, className }: { site: string; ticket: TicketRow; children: ReactNode; className: string }) {
  return (
    <a href={`https://${site}/browse/${ticket.key}`} target="_blank" rel="noreferrer" className={`underline-offset-4 hover:underline ${className}`}>
      {children}
    </a>
  );
}

export function WarningsPanel({
  warnings,
  limit,
  site,
  timeZone,
  sprintStart,
  href,
}: {
  warnings: (TicketRow & { member?: Member })[];
  limit: number;
  site: string;
  timeZone: string;
  sprintStart: Date;
  href?: (memberId: string) => string;
}) {
  if (warnings.length === 0) return null;
  return (
    <section className="rounded-2xl border border-negative/40 bg-white p-5 sm:p-7" aria-labelledby="warnings">
      <h2 id="warnings" className="flex items-center gap-2.5 font-semibold text-negative-ink">
        <TriangleAlert className="size-5 shrink-0" aria-hidden />
        {warnings.length} {plural(warnings.length, "ticket")} in progress for more than {number(limit)} {plural(limit, "day")}
      </h2>
      <ul className="mt-2 divide-y divide-line">
        {warnings.map((w) => (
          <li key={`${w.key} ${w.member?.id}`} className="flex flex-wrap items-center gap-x-5 gap-y-1 py-3.5 sm:flex-nowrap">
            <span className="w-full shrink-0 font-display text-lg font-semibold text-negative-ink sm:w-24">{days(w.totalDays)}</span>
            <div className="min-w-0 flex-1 basis-60">
              <TicketLink site={site} ticket={w} className="font-medium wrap-anywhere">
                {w.key} <bdi>{w.title}</bdi>
              </TicketLink>
              <p className="mt-0.5 text-sm text-muted">
                In progress since {formatDay(toLocalISO(w.since!, timeZone))}
                {w.totalDays - w.days > 0.005 && w.since! < sprintStart.getTime() && ", carried over from an earlier sprint"}
              </p>
            </div>
            {w.member && href && (
              <Link href={href(w.member.id)} className="text-sm font-medium underline-offset-4 hover:underline">
                <bdi>{w.member.name}</bdi>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const cell = "border-t border-line px-2 py-3 text-end tabular-nums last:pr-0 sm:px-3";
const head = "px-2 pb-2.5 text-end text-sm font-medium text-muted last:pr-0 sm:px-3";

export function PeopleTable({
  members,
  report,
  limit,
  href,
}: {
  members: Member[];
  report: SprintReport;
  limit: number;
  href: (memberId: string) => string;
}) {
  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="people">
      <h2 id="people" className="mb-4 font-semibold">By person</h2>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th scope="col" className="pb-2.5 text-start text-sm font-medium text-muted">Name</th>
              <th scope="col" className={head}>Done</th>
              <th scope="col" className={head}>Points done</th>
              <th scope="col" className={head}>To QA</th>
              <th scope="col" className={head}>Points to QA</th>
              {report.sprint.active && (
                <th scope="col" className={`${head} max-sm:hidden`}>Over {number(limit)} {plural(limit, "day")}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const stats = report.people.get(m.id);
              return (
                <tr key={m.id}>
                  <th scope="row" className="border-t border-line py-3 text-start font-medium">
                    <Link href={href(m.id)} className="underline decoration-line decoration-2 underline-offset-4 hover:decoration-ink">
                      <bdi>{m.name}</bdi>
                    </Link>
                  </th>
                  {stats ? (
                    <>
                      <td className={cell}>{stats.totals.done}</td>
                      <td className={cell}>{number(stats.totals.donePoints)}</td>
                      <td className={cell}>{stats.totals.qa}</td>
                      <td className={cell}>{number(stats.totals.qaPoints)}</td>
                      {report.sprint.active && (
                        <td className={`${cell} max-sm:hidden ${stats.warnings.length ? "font-semibold text-negative-ink" : "text-muted"}`}>
                          {stats.warnings.length}
                        </td>
                      )}
                    </>
                  ) : (
                    <td colSpan={report.sprint.active ? 5 : 4} className={`${cell} text-sm text-muted`}>No Jira account chosen</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const STATUS: Record<Meaning, string> = {
  todo: "bg-note-soft text-note-ink",
  progress: "bg-note-soft text-note-ink",
  qa: "bg-qa-soft text-qa-ink",
  done: "bg-positive-soft text-positive-ink",
};

export function TicketTable({
  tickets,
  limit,
  site,
  name,
}: {
  tickets: TicketRow[];
  limit: number;
  site: string;
  name: string;
}) {
  // One scale for every bar, with room for the limit line.
  const scale = Math.max(limit * 2, ...tickets.map((t) => t.totalDays));
  const share = (value: number) => `${(value / scale) * 100}%`;
  const status = (t: TicketRow) => (
    <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-semibold sm:text-sm ${STATUS[t.meaning ?? "todo"]}`}>
      <bdi>{t.status}</bdi>
    </span>
  );
  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="tickets">
      <h2 id="tickets" className="font-semibold">Tickets worked on this sprint</h2>
      {tickets.length === 0 ? (
        <p className="mt-4 rounded-xl bg-canvas px-5 py-10 text-center text-muted">
          <bdi>{name}</bdi> has no tickets in this sprint yet.
        </p>
      ) : (
        <>
          <p className="mt-1.5 mb-5 text-sm text-muted">
            Time spent is the working days a ticket was in progress with <bdi>{name}</bdi>. The line on each bar marks {number(limit)} {plural(limit, "day")}.
          </p>
          <table className="w-full">
            <thead>
              <tr>
                <th scope="col" className="pb-2.5 text-start text-sm font-medium text-muted">Ticket</th>
                <th scope="col" className={`${head} text-start max-sm:hidden`}>Status</th>
                <th scope="col" className={head}>Points</th>
                <th scope="col" className={`${head} w-28 text-start sm:w-[27%]`}>Time spent</th>
                <th scope="col" className={`${head} max-sm:hidden`}>Logged</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.key}>
                  <th scope="row" className="border-t border-line py-3.5 text-start font-normal">
                    <TicketLink site={site} ticket={t} className="block wrap-anywhere">
                      <span className="block text-sm font-semibold text-muted">{t.key}</span>
                      <bdi>{t.title}</bdi>
                    </TicketLink>
                    <span className="mt-1.5 block sm:hidden">{status(t)}</span>
                  </th>
                  <td className={`${cell} text-start max-sm:hidden`}>{status(t)}</td>
                  <td className={cell}>{t.points === null ? <span className="text-muted">None</span> : number(t.points)}</td>
                  <td className={`${cell} text-start`}>
                    <p className={`text-sm font-semibold ${t.over ? "text-negative-ink" : ""}`}>{days(t.days)}</p>
                    <div aria-hidden className="relative mt-1.5 h-2 rounded bg-note-soft">
                      <div className={`h-full rounded ${t.over ? "bg-negative" : "bg-note"}`} style={{ width: share(t.days) }} />
                      <div className="absolute -top-0.5 h-3 w-0.5 bg-ink" style={{ left: share(limit) }} />
                    </div>
                    {t.totalDays - t.days > 0.05 && (
                      <p className="mt-1.5 text-sm text-muted">{days(t.totalDays)} in total</p>
                    )}
                  </td>
                  <td className={`${cell} text-sm max-sm:hidden`}>
                    <span className={t.loggedSeconds ? "" : "text-muted"}>{logged(t.loggedSeconds)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
