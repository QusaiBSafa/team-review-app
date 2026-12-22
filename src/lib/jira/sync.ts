import "server-only";
import { and, eq, isNotNull, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { jiraConnection, jiraSprint, jiraSprintTicket, jiraTicket } from "@/db/schema";
import { getBoard, getPeople, getSprints, getSprintTickets, getTicketTypes, JiraError, type Credentials } from "./client";
import { decryptToken } from "./crypto";

/** How many finished sprints the dashboard offers. */
const PAST_SPRINTS = 6;
/** After this long, a copy that never finished is taken to have been cut off. */
const STUCK_AFTER = 3 * 60_000;

type Connection = typeof jiraConnection.$inferSelect;

export function credentialsOf(connection: Connection): Credentials {
  const token = decryptToken(connection.token, connection.leadId);
  if (!token) throw new JiraError("Your Jira token can't be read any more. Enter it again on the Jira page.");
  return { site: connection.site, cloudId: connection.cloudId, email: connection.email, token };
}

/** Copies the board's recent sprints from Jira. Returns an error to show, or null. */
export async function syncJira(leadId: string): Promise<string | null> {
  const startedAt = new Date();
  // Only one copy runs at a time for a lead.
  const [connection] = await db
    .update(jiraConnection)
    .set({ syncStartedAt: startedAt })
    .where(
      and(
        eq(jiraConnection.leadId, leadId),
        isNotNull(jiraConnection.readyAt),
        or(
          isNull(jiraConnection.syncStartedAt),
          lt(jiraConnection.syncStartedAt, new Date(startedAt.getTime() - STUCK_AFTER)),
        ),
      ),
    )
    .returning();
  if (!connection?.boardId) return null;

  // Settings saved while a copy runs win: it then stops writing.
  const mine = and(eq(jiraConnection.leadId, leadId), eq(jiraConnection.syncStartedAt, startedAt));
  let error: string | null = null;
  try {
    await copy(connection, connection.boardId, startedAt);
  } catch (cause) {
    if (!(cause instanceof JiraError)) console.error("Jira sync failed", cause);
    error = cause instanceof JiraError ? cause.message : "Couldn't update from Jira. Try again in a minute.";
  }
  await db
    .update(jiraConnection)
    .set({ syncStartedAt: null, syncError: error, ...(error ? {} : { syncedAt: startedAt }) })
    .where(mine);
  return error;
}

async function copy(connection: Connection, boardId: number, startedAt: Date) {
  const { leadId } = connection;
  const jira = credentialsOf(connection);
  const [board, started] = await Promise.all([
    getBoard(jira, boardId, connection.columns),
    getSprints(jira, boardId),
  ]);
  const [people, ticketTypes] = await Promise.all([
    getPeople(jira, board.projectKey),
    getTicketTypes(jira, board.projectKey),
  ]);
  const sprints = [
    ...started.filter((s) => s.active),
    ...started.filter((s) => !s.active).slice(0, PAST_SPRINTS),
  ];
  const final = await db
    .select({ id: jiraSprint.id })
    .from(jiraSprint)
    .where(and(eq(jiraSprint.leadId, leadId), isNotNull(jiraSprint.finalAt)));
  // A finished sprint is copied once. Changing the points field means reading it again.
  const keep = new Set(board.pointsField === connection.pointsField ? final.map((s) => s.id) : []);
  const wanted = sprints.filter((s) => s.active || !keep.has(s.id));
  const loaded: { sprint: (typeof sprints)[number]; tickets: Awaited<ReturnType<typeof getSprintTickets>> }[] = [];
  for (const sprint of wanted) {
    loaded.push({ sprint, tickets: await getSprintTickets(jira, sprint.id, board.pointsField) });
  }

  await db.transaction(async (tx) => {
    // Stops if the lead changed the connection meanwhile, and holds the row until this is written.
    const current = await tx
      .select({ leadId: jiraConnection.leadId })
      .from(jiraConnection)
      .where(and(eq(jiraConnection.leadId, leadId), eq(jiraConnection.syncStartedAt, startedAt)))
      .for("update");
    if (current.length === 0) return;

    await tx
      .update(jiraConnection)
      .set({ ...board, people, ticketTypes })
      .where(eq(jiraConnection.leadId, leadId));

    const ids = sprints.map((s) => s.id);
    const gone = (column: typeof jiraSprint.id | typeof jiraSprintTicket.sprintId) =>
      ids.length > 0 ? notInArray(column, ids) : undefined;
    await tx.delete(jiraSprint).where(and(eq(jiraSprint.leadId, leadId), gone(jiraSprint.id)));
    await tx.delete(jiraSprintTicket).where(and(eq(jiraSprintTicket.leadId, leadId), gone(jiraSprintTicket.sprintId)));

    for (const { sprint, tickets } of loaded) {
      const row = { ...sprint, finalAt: sprint.active ? null : startedAt };
      await tx
        .insert(jiraSprint)
        .values({ leadId, ...row })
        .onConflictDoUpdate({ target: [jiraSprint.leadId, jiraSprint.id], set: row });
      await tx
        .delete(jiraSprintTicket)
        .where(and(eq(jiraSprintTicket.leadId, leadId), eq(jiraSprintTicket.sprintId, sprint.id)));
      for (let i = 0; i < tickets.length; i += 200) {
        const batch = tickets.slice(i, i + 200);
        await tx
          .insert(jiraTicket)
          .values(batch.map((t) => ({ leadId, ...t })))
          .onConflictDoUpdate({
            target: [jiraTicket.leadId, jiraTicket.id],
            set: {
              key: sql`excluded.key`,
              title: sql`excluded.title`,
              type: sql`excluded.type`,
              statusId: sql`excluded.status_id`,
              statusName: sql`excluded.status_name`,
              assigneeId: sql`excluded.assignee_id`,
              points: sql`excluded.points`,
              openedAt: sql`excluded.opened_at`,
              changes: sql`excluded.changes`,
              workLogs: sql`excluded.work_logs`,
            },
          });
        await tx
          .insert(jiraSprintTicket)
          .values(batch.map((t) => ({ leadId, sprintId: sprint.id, ticketId: t.id })));
      }
    }

    const inUse = tx
      .select({ id: jiraSprintTicket.ticketId })
      .from(jiraSprintTicket)
      .where(eq(jiraSprintTicket.leadId, leadId));
    await tx.delete(jiraTicket).where(and(eq(jiraTicket.leadId, leadId), notInArray(jiraTicket.id, inUse)));
  });
}
