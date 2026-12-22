// The counting rules. Pure functions over ticket history, tested in tests/jira-stats.test.mjs.

export const MEANINGS = ["todo", "progress", "qa", "done"] as const;
/** What a board column means for the numbers. */
export type Meaning = (typeof MEANINGS)[number];

export type BoardColumn = { name: string; statusIds: string[]; meaning: Meaning };

/** One change of status, assignee or story points. `at` is in milliseconds. */
export type Change = {
  at: number;
  field: "status" | "assignee" | "points";
  from: string | null;
  to: string | null;
};

export type WorkLog = { accountId: string; at: number; seconds: number };

export type Ticket = {
  key: string;
  title: string;
  type: string;
  statusId: string;
  statusName: string;
  assigneeId: string | null;
  points: number | null;
  openedAt: number;
  changes: Change[];
  workLogs: WorkLog[];
};

export type Rules = {
  columns: BoardColumn[];
  countedTypes: string[];
  workDays: number[];
  warnDays: number;
  timeZone: string;
};

export type SprintWindow = { start: number; end: number; active: boolean };

export type Totals = { done: number; donePoints: number; qa: number; qaPoints: number; noPoints: number };

export type TicketRow = {
  key: string;
  title: string;
  status: string;
  meaning: Meaning | null;
  points: number | null;
  /** Working days in progress with this person during the sprint, and since the ticket began. */
  days: number;
  totalDays: number;
  loggedSeconds: number;
  over: boolean;
  /** Set while the ticket is in progress with this person: when this stretch began. */
  since: number | null;
};

export type PersonStats = { totals: Totals; tickets: TicketRow[]; warnings: TicketRow[] };

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** A shorter stretch is a hand-over: the ticket was reassigned just before it was moved. */
const HAND_OVER = 10 * 60_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function localParts(at: number, timeZone: string) {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, format);
  }
  const part: Record<string, number> = {};
  for (const { type, value } of format.formatToParts(at)) part[type] = Number(value);
  const date = Date.UTC(part.year, part.month - 1, part.day);
  const time = (part.hour * 60 + part.minute) * 60_000 + part.second * 1000 + (at % 1000);
  return { date, time, weekday: new Date(date).getUTCDay() };
}

/** The first moment of the next local day, also on days when the clocks change. */
function nextMidnight(at: number, timeZone: string) {
  const { date, time } = localParts(at, timeZone);
  let guess = at + DAY - time;
  const landed = localParts(guess, timeZone);
  if (landed.date <= date) guess += DAY - landed.time;
  else if (landed.time < 12 * HOUR) guess -= landed.time;
  // Where clocks jump forward at midnight, stepping back lands on the old day.
  return localParts(guess, timeZone).date > date ? guess : at + DAY - time;
}

/** Time between two moments, leaving out days off. A working day counts as 24 hours. */
export function workingTime(from: number, to: number, rules: Pick<Rules, "workDays" | "timeZone">) {
  let total = 0;
  for (let at = from; at < to; ) {
    const next = Math.min(to, Math.max(at + 1, nextMidnight(at, rules.timeZone)));
    if (rules.workDays.includes(localParts(at, rules.timeZone).weekday)) total += next - at;
    at = next;
  }
  return total;
}

type Span = { from: number; to: number; meaning: Meaning | null; statusId: string; assigneeId: string | null };

/** The ticket's life up to a moment, cut wherever its status or assignee changed. */
function spansUntil(ticket: Ticket, end: number, meaningOf: (statusId: string) => Meaning | null) {
  const changes = ticket.changes.toSorted((a, b) => a.at - b.at);
  const first = (field: Change["field"]) => changes.find((c) => c.field === field);
  const startStatus = first("status");
  const startAssignee = first("assignee");
  const startPoints = first("points");
  let statusId = startStatus ? (startStatus.from ?? "") : ticket.statusId;
  let assigneeId = startAssignee ? startAssignee.from : ticket.assigneeId;
  let points = startPoints ? toPoints(startPoints.from) : ticket.points;

  const spans: Span[] = [];
  let from = ticket.openedAt;
  const close = (to: number) => {
    if (to > from) spans.push({ from, to, meaning: meaningOf(statusId), statusId, assigneeId });
    from = Math.max(from, to);
  };
  for (const change of changes) {
    if (change.at > end) break;
    if (change.field === "points") {
      points = toPoints(change.to);
      continue;
    }
    close(change.at);
    if (change.field === "status") statusId = change.to ?? "";
    else assigneeId = change.to;
  }
  close(end);
  return { spans, points, statusId, assigneeId, meaning: meaningOf(statusId) };
}

function toPoints(value: string | null) {
  const points = value === null || value === "" ? NaN : Number(value);
  return Number.isFinite(points) ? points : null;
}

/** Who had the ticket while it was last in progress before a moment. */
function creditedAt(spans: Span[], at: number, fallback: string | null) {
  const before = spans.filter((s) => s.from < at);
  const worked = before.filter((s) => s.meaning === "progress" && s.assigneeId);
  const last = worked.at(-1);
  if (!last) return before.findLast((s) => s.assigneeId)?.assigneeId ?? fallback;
  // Add up the unbroken stretch each person held, so other edits don't look like hand-overs.
  for (let i = worked.length - 1, held = 0; i >= 0; i--) {
    held += worked[i].to - worked[i].from;
    if (held >= HAND_OVER) return worked[i].assigneeId;
    if (worked[i - 1]?.assigneeId !== worked[i].assigneeId) held = 0;
  }
  return last.assigneeId;
}

/** The last time the ticket moved into a column with this meaning, coming from another one. */
function lastEntry(spans: Span[], current: Meaning | null, meaning: Meaning, end: number) {
  const steps = [...spans.map((s) => ({ at: s.from, meaning: s.meaning })), { at: end, meaning: current }];
  return steps.findLast((s, i) => s.meaning === meaning && i > 0 && steps[i - 1].meaning !== meaning)?.at;
}

export const emptyTotals = (): Totals => ({ done: 0, donePoints: 0, qa: 0, qaPoints: 0, noPoints: 0 });

export function addTotals(all: Totals[]): Totals {
  return all.reduce(
    (sum, t) => ({
      done: sum.done + t.done,
      donePoints: sum.donePoints + t.donePoints,
      qa: sum.qa + t.qa,
      qaPoints: sum.qaPoints + t.qaPoints,
      noPoints: sum.noPoints + t.noPoints,
    }),
    emptyTotals(),
  );
}

/** Everything the dashboard shows for a sprint, by Jira account. */
export function sprintStats(
  tickets: Ticket[],
  sprint: SprintWindow,
  accountIds: string[],
  rules: Rules,
  now: number,
): Map<string, PersonStats> {
  const people = new Map<string, PersonStats>(
    accountIds.map((id) => [id, { totals: emptyTotals(), tickets: [], warnings: [] }]),
  );
  const meanings = new Map(rules.columns.flatMap((c) => c.statusIds.map((id) => [id, c.meaning] as const)));
  const columnNames = new Map(rules.columns.flatMap((c) => c.statusIds.map((id) => [id, c.name] as const)));
  const meaningOf = (statusId: string) => meanings.get(statusId) ?? null;
  const end = sprint.active ? now : sprint.end;
  const inSprint = (at: number | undefined): at is number =>
    at !== undefined && at >= sprint.start && at <= end;

  for (const ticket of tickets) {
    if (!rules.countedTypes.includes(ticket.type) || ticket.openedAt > end) continue;
    const { spans, points, statusId, assigneeId, meaning } = spansUntil(ticket, end, meaningOf);
    const qaAt = lastEntry(spans, meaning, "qa", end);
    const doneAt = meaning === "done" ? lastEntry(spans, meaning, "done", end) : undefined;
    const qaBy = inSprint(qaAt) ? creditedAt(spans, qaAt, assigneeId) : null;
    const doneBy = inSprint(doneAt) ? creditedAt(spans, doneAt, assigneeId) : null;

    for (const [id, person] of people) {
      const mine = spans.filter((s) => s.meaning === "progress" && s.assigneeId === id);
      let inWindow = 0;
      let total = 0;
      for (const s of mine) {
        const before = workingTime(s.from, Math.min(s.to, sprint.start), rules);
        const during = workingTime(Math.max(s.from, sprint.start), s.to, rules);
        total += before + during;
        inWindow += during;
      }
      const loggedSeconds = ticket.workLogs
        .filter((w) => w.accountId === id && w.at >= sprint.start && w.at <= end)
        .reduce((sum, w) => sum + w.seconds, 0);

      const { totals } = person;
      if (qaBy === id) {
        totals.qa += 1;
        totals.qaPoints += points ?? 0;
      }
      if (doneBy === id) {
        totals.done += 1;
        totals.donePoints += points ?? 0;
      }
      if ((qaBy === id || doneBy === id) && points === null) totals.noPoints += 1;
      if (!inWindow && !loggedSeconds && qaBy !== id && doneBy !== id) continue;

      const working = meaning === "progress" && assigneeId === id;
      let since: number | null = null;
      if (working) {
        for (let i = spans.length - 1; i >= 0; i--) {
          if (spans[i].meaning !== "progress" || spans[i].assigneeId !== id) break;
          since = spans[i].from;
        }
      }
      const row: TicketRow = {
        key: ticket.key,
        title: ticket.title,
        status: columnNames.get(statusId) ?? (statusId === ticket.statusId ? ticket.statusName : "Not on the board"),
        meaning,
        points,
        days: inWindow / DAY,
        totalDays: total / DAY,
        loggedSeconds,
        over: total / DAY > rules.warnDays,
        since,
      };
      person.tickets.push(row);
      if (sprint.active && working && row.over) person.warnings.push(row);
    }
  }

  const order: (Meaning | null)[] = ["progress", "qa", "todo", null, "done"];
  for (const person of people.values()) {
    person.tickets.sort(
      (a, b) =>
        order.indexOf(a.meaning) - order.indexOf(b.meaning) ||
        b.totalDays - a.totalDays ||
        a.key.localeCompare(b.key, "en", { numeric: true }),
    );
    person.warnings.sort((a, b) => b.totalDays - a.totalDays);
  }
  return people;
}
