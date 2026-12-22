import "server-only";
import { and, asc, count, desc, eq, gte, ilike, isNull, lte, max, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { feedback, member } from "@/db/schema";
import { addDays, bucketLabel, bucketStart, bucketStarts, isDate, today, unitFor } from "./dates";
import { requireUser } from "./session";
import {
  FEEDBACK_TYPES,
  PERIODS,
  type Bucket,
  type Counts,
  type Entry,
  type FeedbackType,
  type Member,
  type MemberSummary,
} from "./types";

export const PAGE_SIZE = 30;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export type Filters = {
  memberId?: string;
  type?: FeedbackType;
  from?: string;
  to?: string;
  search?: string;
};

type Params = Record<string, string | string[] | undefined>;

/** Reads filters from the URL and drops anything invalid. */
export function parseFilters(params: Params): Filters {
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  return {
    memberId: isId(params.member) ? params.member : undefined,
    type: FEEDBACK_TYPES.find((type) => type === params.type),
    from: isDate(params.from) ? params.from : undefined,
    to: isDate(params.to) ? params.to : undefined,
    search: search || undefined,
  };
}

export const parsePeriod = (params: Params, fallback: number) =>
  PERIODS.find((p) => String(p.days) === params.period) ??
  PERIODS.find((p) => p.days === fallback)!;

export const periodStart = (days: number) => addDays(today(), 1 - days);

const emptyCounts = (): Counts => ({ positive: 0, negative: 0, note: 0 });

const countOf = (type: FeedbackType) =>
  sql<number>`count(*) filter (where ${feedback.type} = ${type})`.mapWith(Number);

/** All feedback conditions start from the signed-in lead, so no query can reach other teams. */
function where(leadId: string, filters: Filters): SQL | undefined {
  const escaped = filters.search?.replace(/[\\%_]/g, "\\$&");
  return and(
    eq(member.leadId, leadId),
    filters.memberId ? eq(feedback.memberId, filters.memberId) : undefined,
    filters.type ? eq(feedback.type, filters.type) : undefined,
    filters.from ? gte(feedback.occurredOn, filters.from) : undefined,
    filters.to ? lte(feedback.occurredOn, filters.to) : undefined,
    escaped ? ilike(feedback.body, `%${escaped}%`) : undefined,
  );
}

const memberColumns = {
  id: member.id,
  name: member.name,
  role: member.role,
  startDate: member.startDate,
  jiraAccountId: member.jiraAccountId,
  archived: sql<boolean>`${member.archivedAt} is not null`,
};

export const getMembers = cache(async (): Promise<Member[]> => {
  const user = await requireUser();
  return db
    .select(memberColumns)
    .from(member)
    .where(eq(member.leadId, user.id))
    .orderBy(asc(member.name));
});

export async function getMember(id: string): Promise<Member | undefined> {
  return (await getMembers()).find((m) => m.id === id);
}

/** Active members with totals since a date, and the date of their latest feedback ever. */
export async function getTeamSummary(from: string): Promise<MemberSummary[]> {
  const user = await requireUser();
  const inPeriod = (type: FeedbackType) =>
    sql<number>`count(*) filter (where ${feedback.type} = ${type} and ${feedback.occurredOn} >= ${from})`.mapWith(
      Number,
    );
  const rows = await db
    .select({
      ...memberColumns,
      positive: inPeriod("positive"),
      negative: inPeriod("negative"),
      note: inPeriod("note"),
      lastOn: max(feedback.occurredOn),
    })
    .from(member)
    .leftJoin(feedback, eq(feedback.memberId, member.id))
    .where(and(eq(member.leadId, user.id), isNull(member.archivedAt)))
    .groupBy(member.id)
    .orderBy(asc(member.name));
  return rows.map(({ positive, negative, note, ...rest }) => ({
    ...rest,
    counts: { positive, negative, note },
  }));
}

export async function getCounts(filters: Filters): Promise<Counts> {
  const user = await requireUser();
  const [row] = await db
    .select({ positive: countOf("positive"), negative: countOf("negative"), note: countOf("note") })
    .from(feedback)
    .innerJoin(member, eq(feedback.memberId, member.id))
    .where(where(user.id, filters));
  return row ?? emptyCounts();
}

/** Matching entries, newest first. */
const selectEntries = (leadId: string, filters: Filters) =>
  db
    .select({
      id: feedback.id,
      memberId: feedback.memberId,
      memberName: member.name,
      type: feedback.type,
      body: feedback.body,
      occurredOn: feedback.occurredOn,
    })
    .from(feedback)
    .innerJoin(member, eq(feedback.memberId, member.id))
    .where(where(leadId, filters))
    .orderBy(desc(feedback.occurredOn), desc(feedback.createdAt), desc(feedback.id));

export async function getEntries(
  filters: Filters,
  { limit = PAGE_SIZE, offset = 0 } = {},
): Promise<Entry[]> {
  const user = await requireUser();
  return selectEntries(user.id, filters).limit(limit).offset(offset);
}

/** Every matching entry, for exports. */
export async function getAllEntries(filters: Filters): Promise<Entry[]> {
  const user = await requireUser();
  return selectEntries(user.id, filters);
}

/** Counts per day, week or month, including empty ones, from a period's start to now. */
export async function getTrend(days: number, memberId?: string): Promise<Bucket[]> {
  const user = await requireUser();
  const from = periodStart(days);
  const unit = unitFor(days);
  const rows = await db
    .select({ day: feedback.occurredOn, type: feedback.type, total: count() })
    .from(feedback)
    .innerJoin(member, eq(feedback.memberId, member.id))
    .where(where(user.id, { from, memberId }))
    .groupBy(feedback.occurredOn, feedback.type);

  const buckets = bucketStarts(from, today(), unit).map((start) => ({
    start,
    label: bucketLabel(start, unit),
    ...emptyCounts(),
  }));
  const byStart = new Map(buckets.map((b) => [b.start, b]));
  for (const row of rows) {
    // East of UTC, "today" can already be tomorrow here. Count it in the latest bucket.
    const bucket = byStart.get(bucketStart(row.day, unit)) ?? buckets[buckets.length - 1];
    bucket[row.type] += row.total;
  }
  return buckets;
}
