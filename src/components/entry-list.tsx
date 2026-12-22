"use client";

import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteFeedback } from "@/lib/actions";
import { formatDate, formatMonth } from "@/lib/dates";
import { TYPE_LABEL, type Entry } from "@/lib/types";
import { TypeMark } from "./ui";
import { useWorkspace } from "./workspace";

function EntryItem({ entry, showMember }: { entry: Entry; showMember: boolean }) {
  const { open, notify } = useWorkspace();
  const [confirming, setConfirming] = useState(false);
  const [deleting, startDeleting] = useTransition();

  const remove = () =>
    startDeleting(async () => {
      try {
        const result = await deleteFeedback(entry.id);
        notify(result.ok ? "Feedback deleted" : result.error);
      } catch {
        notify("Couldn't delete. Try again.");
      }
    });

  return (
    <li className="flex gap-3.5 py-4">
      <TypeMark type={entry.type} className="mt-0.5 size-7" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="pt-1 text-sm text-muted">
            {showMember && (
              <>
                <Link href={`/team/${entry.memberId}`} className="font-semibold text-ink underline-offset-4 hover:underline">
                  <bdi>{entry.memberName}</bdi>
                </Link>
                {" · "}
              </>
            )}
            {TYPE_LABEL[entry.type]}{" · "}
            <time className="whitespace-nowrap" dateTime={entry.occurredOn}>{formatDate(entry.occurredOn)}</time>
          </p>
          <div className="-my-1.5 -mr-2 flex shrink-0 text-muted">
            <button
              type="button"
              aria-label="Edit feedback"
              onClick={() => open({ kind: "feedback", entry })}
              className="grid size-10 place-items-center rounded-lg hover:bg-canvas hover:text-ink"
            >
              <Pencil className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Delete feedback"
              onClick={() => setConfirming(true)}
              className="grid size-10 place-items-center rounded-lg hover:bg-negative-soft hover:text-negative-ink"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        </div>
        <p dir="auto" className="mt-1 w-fit max-w-[68ch] leading-relaxed wrap-anywhere whitespace-pre-line">{entry.body}</p>
        {confirming && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-negative-soft p-2 pl-4 text-sm font-medium text-negative-ink">
            <span className="mr-auto">Delete this for good?</span>
            <button type="button" onClick={() => setConfirming(false)} className="btn btn-quiet min-h-10">Keep it</button>
            <button type="button" autoFocus disabled={deleting} onClick={remove} className="btn min-h-10 bg-negative-ink text-white">
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

export function EntryList({
  entries,
  showMember = true,
  byMonth = false,
}: {
  entries: Entry[];
  showMember?: boolean;
  byMonth?: boolean;
}) {
  const groups: { title: string; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const title = byMonth ? formatMonth(entry.occurredOn) : "";
    if (groups.at(-1)?.title !== title) groups.push({ title, entries: [] });
    groups.at(-1)!.entries.push(entry);
  }
  return groups.map((group, index) => (
    <section key={group.title} className={index > 0 ? "mt-6" : undefined}>
      {group.title && <h3 className="text-sm font-semibold">{group.title}</h3>}
      <ul className="divide-y divide-line">
        {group.entries.map((entry) => (
          <EntryItem key={entry.id} entry={entry} showMember={showMember} />
        ))}
      </ul>
    </section>
  ));
}
