"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { feedback, member } from "@/db/schema";
import { addDays, isDate, today } from "./dates";
import { requireUser } from "./session";
import { FEEDBACK_TYPES } from "./types";

export type Result = { ok: true } | { ok: false; error: string };

const id = z.uuid();
const day = z.string().refine(isDate, "Choose a valid date.");

const memberInput = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(100, "Keep the name under 100 characters."),
  role: z.string().trim().max(100, "Keep the role under 100 characters."),
  startDate: day.nullable(),
});

const feedbackInput = z.object({
  type: z.enum(FEEDBACK_TYPES),
  body: z
    .string()
    .trim()
    .min(1, "Write a short note first.")
    .max(4000, "Keep the note under 4,000 characters."),
  // One day of slack, because the person's clock can be ahead of the server's.
  occurredOn: day.refine((d) => d <= addDays(today(), 1), "The date can't be in the future."),
});

export type MemberInput = z.infer<typeof memberInput>;
export type FeedbackInput = z.infer<typeof feedbackInput>;

const NOT_FOUND: Result = { ok: false, error: "This no longer exists. Refresh the page." };
const invalid = (error: z.ZodError): Result => ({ ok: false, error: error.issues[0].message });

function done(changed: number | null): Result {
  if (!changed) return NOT_FOUND;
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveMember(memberId: string | null, input: MemberInput): Promise<Result> {
  const user = await requireUser();
  const parsed = memberInput.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (memberId === null) {
    const added = await db.insert(member).values({ ...parsed.data, leadId: user.id });
    return done(added.rowCount);
  }
  if (!id.safeParse(memberId).success) return NOT_FOUND;
  const updated = await db
    .update(member)
    .set(parsed.data)
    .where(and(eq(member.id, memberId), eq(member.leadId, user.id)));
  return done(updated.rowCount);
}

export async function setMemberArchived(memberId: string, archived: boolean): Promise<Result> {
  const user = await requireUser();
  if (!id.safeParse(memberId).success) return NOT_FOUND;
  const updated = await db
    .update(member)
    .set({ archivedAt: archived ? new Date() : null })
    .where(and(eq(member.id, memberId), eq(member.leadId, user.id)));
  return done(updated.rowCount);
}

export async function addFeedback(memberId: string, input: FeedbackInput): Promise<Result> {
  const user = await requireUser();
  if (!id.safeParse(memberId).success) return { ok: false, error: "Choose a team member." };
  const parsed = feedbackInput.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const [owned] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.id, memberId), eq(member.leadId, user.id), isNull(member.archivedAt)));
  if (!owned) return NOT_FOUND;
  const added = await db.insert(feedback).values({ ...parsed.data, memberId });
  return done(added.rowCount);
}

const ownMembers = (leadId: string) =>
  db.select({ id: member.id }).from(member).where(eq(member.leadId, leadId));

export async function updateFeedback(entryId: string, input: FeedbackInput): Promise<Result> {
  const user = await requireUser();
  if (!id.safeParse(entryId).success) return NOT_FOUND;
  const parsed = feedbackInput.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const updated = await db
    .update(feedback)
    .set(parsed.data)
    .where(and(eq(feedback.id, entryId), inArray(feedback.memberId, ownMembers(user.id))));
  return done(updated.rowCount);
}

export async function deleteFeedback(entryId: string): Promise<Result> {
  const user = await requireUser();
  if (!id.safeParse(entryId).success) return NOT_FOUND;
  const deleted = await db
    .delete(feedback)
    .where(and(eq(feedback.id, entryId), inArray(feedback.memberId, ownMembers(user.id))));
  return done(deleted.rowCount);
}
