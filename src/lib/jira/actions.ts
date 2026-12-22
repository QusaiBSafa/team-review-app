"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { jiraConnection, jiraSprint, jiraSprintTicket, jiraTicket, member } from "@/db/schema";
import type { Result } from "../actions";
import { isDate } from "../dates";
import { requireUser } from "../session";
import { getBoard, getBoards, getPeople, getTicketTypes, JiraError, parseSite, signIn } from "./client";
import { encryptToken } from "./crypto";
import { MEANINGS } from "./stats";
import { credentialsOf } from "./sync";

const fail = (error: string): Result => ({ ok: false, error });
const invalid = (error: z.ZodError) => fail(error.issues[0].message);

/** Runs work that talks to Jira, and turns its failures into messages for the page. */
async function withJira(work: () => Promise<Result>): Promise<Result> {
  try {
    const result = await work();
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (error instanceof JiraError) return fail(error.message);
    throw error;
  }
}

const connectInput = z.object({
  site: z.string().max(300),
  email: z.string().trim().pipe(z.email("Enter the email of your Jira account.")),
  token: z.string().trim().min(1, "Enter an API token.").max(2000),
  expiresOn: z.string().refine(isDate, "Choose a valid date.").nullable(),
});
export type ConnectInput = z.infer<typeof connectInput>;

/** Saves a connection after checking it. A new address or token is always checked together. */
export async function connectJira(input: ConnectInput): Promise<Result> {
  const user = await requireUser();
  const parsed = connectInput.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { email, token, expiresOn } = parsed.data;
  const site = parseSite(parsed.data.site);
  if (!site) return fail("Enter a Jira Cloud address, such as yourcompany.atlassian.net.");

  return withJira(async () => {
    const jira = await signIn(site, email, token);
    const boards = await getBoards(jira);
    if (boards.length === 0) return fail("This Jira account can't see any board with sprints.");
    const values = {
      site,
      email,
      cloudId: jira.cloudId,
      token: encryptToken(token, user.id),
      tokenExpiresOn: expiresOn,
      boards,
      syncStartedAt: null,
      syncError: null,
    };
    await db.transaction(async (tx) => {
      const [before] = await tx.select().from(jiraConnection).where(eq(jiraConnection.leadId, user.id)).for("update");
      if (before && before.site !== site) await forget(tx, user.id);
      await tx
        .insert(jiraConnection)
        .values({ leadId: user.id, ...values })
        .onConflictDoUpdate({ target: jiraConnection.leadId, set: values });
    });
    return { ok: true };
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Removes the connection with everything copied from Jira. */
async function forget(tx: Tx, leadId: string) {
  await tx.update(member).set({ jiraAccountId: null }).where(eq(member.leadId, leadId));
  await tx.delete(jiraConnection).where(eq(jiraConnection.leadId, leadId));
}

export async function disconnectJira(): Promise<Result> {
  const user = await requireUser();
  await db.transaction((tx) => forget(tx, user.id));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Reads a board's columns, ticket types and people, ready for the lead to check. */
export async function chooseBoard(boardId: number): Promise<Result> {
  const user = await requireUser();
  const [connection] = await db.select().from(jiraConnection).where(eq(jiraConnection.leadId, user.id));
  if (!connection?.boards.some((b) => b.id === boardId)) return fail("Choose a board from the list.");

  return withJira(async () => {
    const jira = credentialsOf(connection);
    const board = await getBoard(jira, boardId, connection.columns);
    const [people, ticketTypes] = await Promise.all([
      getPeople(jira, board.projectKey),
      getTicketTypes(jira, board.projectKey),
    ]);
    const kept = connection.countedTypes.filter((t) => ticketTypes.includes(t));
    const usual = ticketTypes.filter((t) => t === "Story" || t === "Bug");
    await db.transaction(async (tx) => {
      const mine = <T extends typeof jiraSprint | typeof jiraTicket | typeof jiraSprintTicket>(table: T) =>
        eq(table.leadId, user.id);
      await tx.delete(jiraSprint).where(mine(jiraSprint));
      await tx.delete(jiraSprintTicket).where(mine(jiraSprintTicket));
      await tx.delete(jiraTicket).where(mine(jiraTicket));
      await tx
        .update(jiraConnection)
        .set({
          ...board,
          boardId,
          people,
          ticketTypes,
          countedTypes: kept.length ? kept : usual.length ? usual : ticketTypes,
          readyAt: null,
          syncStartedAt: null,
          syncedAt: null,
          syncError: null,
        })
        .where(eq(jiraConnection.leadId, user.id));
    });
    return { ok: true };
  });
}

const settingsInput = z.object({
  meanings: z.array(z.enum(MEANINGS)).max(100),
  countedTypes: z.array(z.string()).min(1, "Tick at least one ticket type."),
  accounts: z.array(z.object({ memberId: z.uuid(), accountId: z.string().nullable() })).max(500),
  workDays: z.array(z.int().min(0).max(6)).min(1, "Tick at least one working day.").max(7),
  warnDays: z
    .number("Enter after how many days to warn.")
    .min(0.5, "Warn after at least half a day.")
    .max(60, "Warn after at most 60 days."),
  timeZone: z.string().refine((zone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, "Your browser's time zone isn't supported."),
});
export type SettingsInput = z.infer<typeof settingsInput>;

export async function saveJiraSettings(input: SettingsInput): Promise<Result> {
  const user = await requireUser();
  const parsed = settingsInput.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { meanings, countedTypes, accounts, workDays, warnDays, timeZone } = parsed.data;
  if (!meanings.includes("done")) return fail("Choose which column means Done.");
  if (!meanings.includes("progress")) return fail("Choose which column means In progress.");
  const chosen = accounts.flatMap((a) => a.accountId ?? []);
  if (new Set(chosen).size !== chosen.length) return fail("Two team members have the same Jira account.");

  const result = await db.transaction(async (tx): Promise<Result> => {
    const [connection] = await tx
      .select()
      .from(jiraConnection)
      .where(eq(jiraConnection.leadId, user.id))
      .for("update");
    if (!connection?.boardId || connection.columns.length !== meanings.length) {
      return fail("The board changed in Jira. Refresh the page and check the columns.");
    }
    if (countedTypes.some((t) => !connection.ticketTypes.includes(t))) {
      return fail("The ticket types changed in Jira. Refresh the page.");
    }
    if (chosen.some((id) => !connection.people.some((p) => p.id === id))) {
      return fail("Choose Jira accounts from the list.");
    }
    await tx
      .update(jiraConnection)
      .set({
        columns: connection.columns.map((c, i) => ({ ...c, meaning: meanings[i] })),
        countedTypes,
        workDays,
        warnDays,
        timeZone,
        readyAt: connection.readyAt ?? new Date(),
        syncStartedAt: null, // A copy already running would write the old settings back.
      })
      .where(eq(jiraConnection.leadId, user.id));
    for (const { memberId, accountId } of accounts) {
      await tx
        .update(member)
        .set({ jiraAccountId: accountId })
        .where(and(eq(member.leadId, user.id), eq(member.id, memberId)));
    }
    return { ok: true };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
