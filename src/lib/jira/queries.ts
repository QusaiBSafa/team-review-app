import "server-only";
import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { jiraConnection, jiraSprint, jiraSprintTicket, jiraTicket } from "@/db/schema";
import { requireUser } from "../session";
import type { Member } from "../types";
import { addTotals, emptyTotals, sprintStats, type PersonStats, type Totals, type TicketRow } from "./stats";

/** Opening the dashboard asks Jira for news when the copy is older than this. */
const FRESH_FOR = 15 * 60_000;

const { token, ...withoutToken } = getTableColumns(jiraConnection);
void token;

/** The lead's connection. The token is left out, so no page can pass it to the browser. */
export const getJira = cache(async () => {
  const user = await requireUser();
  const [connection] = await db
    .select(withoutToken)
    .from(jiraConnection)
    .where(eq(jiraConnection.leadId, user.id));
  return connection ?? null;
});
export type Jira = NonNullable<Awaited<ReturnType<typeof getJira>>>;

export type Sprint = typeof jiraSprint.$inferSelect;

export type SprintReport = {
  sprint: Sprint;
  sprints: Sprint[];
  totals: Totals;
  /** By member id. Members without a Jira account are missing. */
  people: Map<string, PersonStats>;
  warnings: (TicketRow & { member: Member })[];
};

/** Numbers for one sprint: the one asked for, or else the newest active one. */
export async function getSprintReport(
  jira: Jira,
  members: Member[],
  sprintId: number | null,
): Promise<SprintReport | null> {
  const user = await requireUser();
  const sprints = await db
    .select()
    .from(jiraSprint)
    .where(eq(jiraSprint.leadId, user.id))
    .orderBy(desc(jiraSprint.active), desc(jiraSprint.startedAt));
  const sprint = sprints.find((s) => s.id === sprintId) ?? sprints[0];
  if (!sprint) return null;

  const rows = await db
    .select({ ticket: jiraTicket })
    .from(jiraSprintTicket)
    .innerJoin(
      jiraTicket,
      and(eq(jiraTicket.leadId, jiraSprintTicket.leadId), eq(jiraTicket.id, jiraSprintTicket.ticketId)),
    )
    .where(and(eq(jiraSprintTicket.leadId, user.id), eq(jiraSprintTicket.sprintId, sprint.id)));

  const matched = members.filter((m) => m.jiraAccountId);
  const stats = sprintStats(
    rows.map(({ ticket }) => ({ ...ticket, openedAt: ticket.openedAt.getTime() })),
    { start: sprint.startedAt.getTime(), end: sprint.endsAt.getTime(), active: sprint.active },
    matched.map((m) => m.jiraAccountId!),
    jira,
    Date.now(),
  );
  const people = new Map(matched.map((m) => [m.id, stats.get(m.jiraAccountId!)!]));
  return {
    sprint,
    sprints,
    people,
    totals: people.size ? addTotals([...people.values()].map((p) => p.totals)) : emptyTotals(),
    warnings: matched
      .flatMap((m) => people.get(m.id)!.warnings.map((w) => ({ ...w, member: m })))
      .sort((a, b) => b.totalDays - a.totalDays),
  };
}

export const isStale = (jira: Jira) =>
  !jira.syncedAt || Date.now() - jira.syncedAt.getTime() > FRESH_FOR;
