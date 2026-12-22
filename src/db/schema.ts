import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { BoardColumn, Change, WorkLog } from "@/lib/jira/stats";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// Tables used by Better Auth. Property names must match its field names.
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  ...timestamps,
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// Application tables.
export const feedbackType = pgEnum("feedback_type", ["positive", "negative", "note"]);

export const member = pgTable(
  "member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: text("lead_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    role: text("role").notNull().default(""),
    startDate: date("start_date"),
    jiraAccountId: text("jira_account_id"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("member_lead_idx").on(t.leadId)],
);

export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    type: feedbackType("type").notNull(),
    body: text("body").notNull(),
    occurredOn: date("occurred_on").notNull(),
    ...timestamps,
  },
  (t) => [
    index("feedback_member_date_idx").on(t.memberId, t.occurredOn),
    check("feedback_body_not_blank", sql`length(trim(${t.body})) > 0`),
  ],
);

// Jira. One connection per lead. Tickets are a copy of what Jira holds, history included, so every
// number is worked out when a page opens and follows the settings of the moment.
export const jiraConnection = pgTable("jira_connection", {
  leadId: text("lead_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  site: text("site").notNull(),
  // Set when the token has limited scopes. Those only work through Atlassian's gateway.
  cloudId: text("cloud_id"),
  email: text("email").notNull(),
  token: text("token").notNull(), // Encrypted, see lib/jira/crypto.ts.
  tokenExpiresOn: date("token_expires_on"),
  boards: jsonb("boards").$type<{ id: number; name: string }[]>().notNull().default([]),
  boardId: integer("board_id"),
  projectKey: text("project_key"),
  pointsField: text("points_field"),
  columns: jsonb("columns").$type<BoardColumn[]>().notNull().default([]),
  people: jsonb("people").$type<{ id: string; name: string }[]>().notNull().default([]),
  ticketTypes: jsonb("ticket_types").$type<string[]>().notNull().default([]),
  countedTypes: jsonb("counted_types").$type<string[]>().notNull().default([]),
  workDays: jsonb("work_days").$type<number[]>().notNull().default([0, 1, 2, 3, 4]), // 0 is Sunday.
  warnDays: real("warn_days").notNull().default(2),
  timeZone: text("time_zone").notNull().default("UTC"),
  // Set once the lead has saved the settings. The dashboard shows Jira only after that.
  readyAt: timestamp("ready_at", { withTimezone: true }),
  syncStartedAt: timestamp("sync_started_at", { withTimezone: true }),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  syncError: text("sync_error"),
  ...timestamps,
});

const jiraLead = () =>
  text("lead_id")
    .notNull()
    .references(() => jiraConnection.leadId, { onDelete: "cascade" });

export const jiraSprint = pgTable(
  "jira_sprint",
  {
    leadId: jiraLead(),
    id: integer("id").notNull(),
    name: text("name").notNull(),
    active: boolean("active").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    // When it was completed, or when it is planned to end.
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    // Set after its tickets were copied following its completion, so it isn't copied again.
    finalAt: timestamp("final_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.leadId, t.id] })],
);

export const jiraTicket = pgTable(
  "jira_ticket",
  {
    leadId: jiraLead(),
    id: text("id").notNull(),
    key: text("key").notNull(),
    title: text("title").notNull(),
    type: text("type").notNull(),
    statusId: text("status_id").notNull(),
    statusName: text("status_name").notNull(),
    assigneeId: text("assignee_id"),
    points: real("points"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    changes: jsonb("changes").$type<Change[]>().notNull(),
    workLogs: jsonb("work_logs").$type<WorkLog[]>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.leadId, t.id] })],
);

export const jiraSprintTicket = pgTable(
  "jira_sprint_ticket",
  {
    leadId: jiraLead(),
    sprintId: integer("sprint_id").notNull(),
    ticketId: text("ticket_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.leadId, t.sprintId, t.ticketId] })],
);
