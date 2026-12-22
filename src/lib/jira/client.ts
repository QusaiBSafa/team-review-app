import "server-only";
import { z } from "zod";
import type { BoardColumn, Change, Meaning, WorkLog } from "./stats";

export type Credentials = { site: string; cloudId: string | null; email: string; token: string };

/** Its message is written for the person using the app. */
export class JiraError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

const SITE = /^[a-z0-9][a-z0-9-]*\.atlassian\.net$/;

/** Accepts a pasted Jira link and keeps only the host. Null when it isn't a Jira Cloud address. */
export function parseSite(input: string): string | null {
  const text = input.trim().toLowerCase();
  try {
    const { hostname } = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`);
    return SITE.test(hostname) ? hostname : null;
  } catch {
    return null;
  }
}

const TIMEOUT = 20_000;
const RETRIES = 3;

async function send(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      // A redirect could carry the token to another site, so none is followed.
      response = await fetch(url, {
        ...init,
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw new JiraError("Couldn't reach Jira. Try again in a minute.");
    }
    if (response.status !== 429 || attempt === RETRIES) return response;
    const wait = Number(response.headers.get("retry-after")) || attempt * 2;
    if (wait > 15) return response;
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
}

async function request<T>(
  jira: Credentials,
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
): Promise<T> {
  const base = jira.cloudId ? `https://api.atlassian.com/ex/jira/${jira.cloudId}` : `https://${jira.site}`;
  const response = await send(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${Buffer.from(`${jira.email}:${jira.token}`).toString("base64")}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const what = path.split("?")[0];
    console.error(`Jira answered ${response.status} to ${what}`);
    throw new JiraError(
      response.status === 401
        ? "Jira didn't accept the token. It may have expired, or it is missing a permission."
        : response.status === 403
          ? "Your Jira account isn't allowed to see this. Ask your Jira admin for access."
          : response.status === 429
            ? "Jira is busy. Try again in a few minutes."
            : "Jira couldn't answer. Try again in a minute.",
      response.status,
    );
  }
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    console.error(`Jira sent an unexpected answer to ${path.split("?")[0]}`, parsed.error.issues.slice(0, 3));
    throw new JiraError("Jira sent an answer the app doesn't understand.");
  }
  return parsed.data;
}

/**
 * Checks the token. A token without limits works on the site itself. One with limited scopes only
 * works through Atlassian's gateway, which needs the site's cloud ID.
 */
export async function signIn(site: string, email: string, token: string): Promise<Credentials> {
  const me = z.object({ accountId: z.string() });
  const direct: Credentials = { site, cloudId: null, email, token };
  try {
    await request(direct, "/rest/api/3/myself", me);
    return direct;
  } catch (error) {
    if (!(error instanceof JiraError) || ![401, 403, 404].includes(error.status)) throw error;
  }
  const info = await send(`https://${site}/_edge/tenant_info`, {});
  const tenant = z.object({ cloudId: z.uuid() }).safeParse(await info.json().catch(() => null));
  if (!tenant.success) throw new JiraError("There is no Jira at this address. Check it for typing mistakes.");
  const scoped: Credentials = { ...direct, cloudId: tenant.data.cloudId };
  try {
    await request(scoped, "/rest/api/3/myself", me);
    return scoped;
  } catch (error) {
    if (error instanceof JiraError && error.status === 401) {
      throw new JiraError("Jira didn't accept this email and token. Check both, or create a new token.", 401);
    }
    throw error;
  }
}

/** Reads every page of an agile list. */
async function pages<T>(jira: Credentials, path: string, item: z.ZodType<T>, limit = 1000): Promise<T[]> {
  const page = z.object({ values: z.array(item), isLast: z.boolean().optional() });
  const all: T[] = [];
  while (all.length < limit) {
    const join = path.includes("?") ? "&" : "?";
    const { values, isLast } = await request(jira, `${path}${join}startAt=${all.length}&maxResults=50`, page);
    all.push(...values);
    if (isLast || values.length === 0) break;
  }
  return all;
}

/** Boards that can have sprints. */
export async function getBoards(jira: Credentials) {
  const boards = await pages(
    jira,
    "/rest/agile/1.0/board",
    z.object({ id: z.number(), name: z.string(), type: z.string() }),
  );
  return boards
    .filter((b) => b.type !== "kanban")
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const QA_NAME = /\bq\.?a\b|test|quality/i;

/** A first guess at what each column means. The lead can change it. */
export function guessMeaning(name: string, index: number, count: number): Meaning {
  if (index === count - 1) return "done";
  if (QA_NAME.test(name)) return "qa";
  return index === 0 ? "todo" : "progress";
}

/** Columns as they are in Jira now, keeping the meanings already chosen for the same names. */
export async function getBoard(jira: Credentials, boardId: number, known: BoardColumn[] = []) {
  const board = await request(
    jira,
    `/rest/agile/1.0/board/${boardId}/configuration`,
    z.object({
      location: z.object({ key: z.string().optional(), projectKeyOrId: z.string().optional() }).optional(),
      columnConfig: z.object({
        columns: z.array(z.object({ name: z.string(), statuses: z.array(z.object({ id: z.string() })) })),
      }),
      estimation: z.object({ field: z.object({ fieldId: z.string() }).optional() }).optional(),
    }),
  );
  // Columns without statuses can't hold tickets.
  const used = board.columnConfig.columns.filter((c) => c.statuses.length > 0);
  const columns: BoardColumn[] = used.map((c, i) => ({
    name: c.name,
    statusIds: c.statuses.map((s) => s.id),
    meaning: known.find((k) => k.name === c.name)?.meaning ?? guessMeaning(c.name, i, used.length),
  }));

  let pointsField = board.estimation?.field?.fieldId ?? null;
  if (!pointsField?.startsWith("customfield_")) {
    // The board estimates in something else, or doesn't say. Look for the field by name.
    const fields = await request(jira, "/rest/api/3/field", z.array(z.object({ id: z.string(), name: z.string() })));
    pointsField = fields.find((f) => /^story points?( estimate)?$/i.test(f.name))?.id ?? null;
  }
  return { columns, pointsField, projectKey: board.location?.key ?? board.location?.projectKeyOrId ?? null };
}

/** Ticket types a team can use, without the ones above a story, such as Epic. */
export async function getTicketTypes(jira: Credentials, projectKey: string | null): Promise<string[]> {
  const type = z.object({ name: z.string(), subtask: z.boolean(), hierarchyLevel: z.number().optional() });
  const types = projectKey
    ? (
        await request(
          jira,
          `/rest/api/3/project/${encodeURIComponent(projectKey)}`,
          z.object({ issueTypes: z.array(type) }),
        )
      ).issueTypes
    : await request(jira, "/rest/api/3/issuetype", z.array(type));
  const usable = types.filter((t) => (t.hierarchyLevel ?? 0) <= 0 && t.name !== "Epic");
  return [...new Set(usable.sort((a, b) => Number(a.subtask) - Number(b.subtask)).map((t) => t.name))];
}

export async function getPeople(jira: Credentials, projectKey: string | null) {
  const path = projectKey
    ? `/rest/api/3/user/assignable/search?project=${encodeURIComponent(projectKey)}&`
    : "/rest/api/3/users/search?";
  const people = await request(
    jira,
    `${path}maxResults=1000`,
    z.array(z.object({ accountId: z.string(), accountType: z.string().optional(), displayName: z.string() })),
  );
  return people
    .filter((p) => (p.accountType ?? "atlassian") === "atlassian")
    .map((p) => ({ id: p.accountId, name: p.displayName }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Sprints that have started, newest first. */
export async function getSprints(jira: Credentials, boardId: number) {
  const date = z.coerce.date().optional();
  const sprints = await pages(
    jira,
    `/rest/agile/1.0/board/${boardId}/sprint?state=active,closed`,
    z.object({
      id: z.number(),
      name: z.string(),
      state: z.string(),
      startDate: date,
      endDate: date,
      completeDate: date,
    }),
    5000,
  );
  return sprints
    .flatMap((s) => {
      const endsAt = s.completeDate ?? s.endDate;
      if (!s.startDate || !endsAt) return [];
      return [{ id: s.id, name: s.name, active: s.state === "active", startedAt: s.startDate, endsAt }];
    })
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}

const workLog = z.object({
  author: z.object({ accountId: z.string() }).optional(),
  started: z.coerce.date(),
  timeSpentSeconds: z.number(),
});
const workLogPage = z.object({ total: z.number(), worklogs: z.array(workLog) });

const issue = z.object({
  id: z.string(),
  key: z.string(),
  fields: z.looseObject({
    summary: z.string().nullish(),
    status: z.object({ id: z.string(), name: z.string() }),
    issuetype: z.object({ name: z.string() }),
    assignee: z.object({ accountId: z.string() }).nullish(),
    created: z.coerce.date(),
    worklog: workLogPage.nullish(),
  }),
});

const toLogs = (logs: z.infer<typeof workLog>[]): WorkLog[] =>
  logs.flatMap((w) =>
    w.author ? [{ accountId: w.author.accountId, at: w.started.getTime(), seconds: w.timeSpentSeconds }] : [],
  );

/** Every ticket in a sprint, with its full history and logged work. */
export async function getSprintTickets(jira: Credentials, sprintId: number, pointsField: string | null) {
  const issues: z.infer<typeof issue>[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await request(
      jira,
      "/rest/api/3/search/jql",
      z.object({ issues: z.array(issue), nextPageToken: z.string().nullish() }),
      {
        jql: `sprint = ${sprintId} ORDER BY key`,
        fields: ["summary", "status", "issuetype", "assignee", "created", "worklog", ...(pointsField ? [pointsField] : [])],
        maxResults: 100,
        nextPageToken,
      },
    );
    issues.push(...page.issues);
    nextPageToken = page.nextPageToken ?? undefined;
  } while (nextPageToken);

  const changes = await getChanges(jira, issues.map((i) => i.id), pointsField);

  const tickets = [];
  for (const { id, key, fields } of issues) {
    let logs = fields.worklog?.worklogs ?? [];
    // Search results carry only the first 20 logs of a ticket.
    if (fields.worklog && fields.worklog.total > logs.length) {
      logs = (await request(jira, `/rest/api/3/issue/${id}/worklog?maxResults=5000`, workLogPage)).worklogs;
    }
    const points = pointsField ? fields[pointsField] : null;
    tickets.push({
      id,
      key,
      title: fields.summary ?? "",
      type: fields.issuetype.name,
      statusId: fields.status.id,
      statusName: fields.status.name,
      assigneeId: fields.assignee?.accountId ?? null,
      points: typeof points === "number" ? points : null,
      openedAt: fields.created,
      changes: changes.get(id) ?? [],
      workLogs: toLogs(logs),
    });
  }
  return tickets;
}

const change = z.object({
  created: z.union([z.number(), z.string()]),
  items: z.array(
    z.object({
      field: z.string(),
      fieldId: z.string().optional(),
      from: z.string().nullish(),
      fromString: z.string().nullish(),
      to: z.string().nullish(),
      toString: z.unknown(), // Every object has one, so a missing value reads as a function.
    }),
  ),
});

/** Jira documents these times as numbers in seconds, but other places use milliseconds or text. */
function toTime(value: number | string) {
  if (typeof value === "string" && !/^\d+$/.test(value)) return Date.parse(value);
  const number = Number(value);
  return number < 1e11 ? number * 1000 : number;
}

async function getChanges(jira: Credentials, ids: string[], pointsField: string | null) {
  const all = new Map<string, Change[]>();
  for (let start = 0; start < ids.length; start += 1000) {
    let nextPageToken: string | undefined;
    do {
      const page = await request(
        jira,
        "/rest/api/3/changelog/bulkfetch",
        z.object({
          issueChangeLogs: z.array(z.object({ issueId: z.string(), changeHistories: z.array(change) })),
          nextPageToken: z.string().nullish(),
        }),
        {
          issueIdsOrKeys: ids.slice(start, start + 1000),
          fieldIds: ["status", "assignee", ...(pointsField ? [pointsField] : [])],
          maxResults: 1000,
          nextPageToken,
        },
      );
      for (const { issueId, changeHistories } of page.issueChangeLogs) {
        const list = all.get(issueId) ?? [];
        all.set(issueId, list);
        for (const { created, items } of changeHistories) {
          const at = toTime(created);
          for (const item of items) {
            const field = item.fieldId ?? item.field;
            if (field === "status" || field === "assignee") {
              list.push({ at, field, from: item.from || null, to: item.to || null });
            } else if (field === pointsField) {
              list.push({ at, field: "points", from: item.fromString || null, to: typeof item.toString === "string" && item.toString ? item.toString : null });
            }
          }
        }
      }
      nextPageToken = page.nextPageToken ?? undefined;
    } while (nextPageToken);
  }
  return all;
}
