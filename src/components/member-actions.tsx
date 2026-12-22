"use client";

import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { useTransition } from "react";
import { setMemberArchived } from "@/lib/actions";
import type { Member } from "@/lib/types";
import { AddFeedbackButton, useWorkspace } from "./workspace";

export function MemberActions({ member }: { member: Member }) {
  const { open, notify } = useWorkspace();
  const [pending, startTransition] = useTransition();

  const toggleArchived = () =>
    startTransition(async () => {
      try {
        const result = await setMemberArchived(member.id, !member.archived);
        notify(
          !result.ok ? result.error : member.archived ? `${member.name} is back on your team` : `${member.name} archived`,
        );
      } catch {
        notify("Couldn't save. Try again.");
      }
    });

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-quiet" onClick={() => open({ kind: "member", member })}>
        <Pencil className="size-4" aria-hidden /> Edit
      </button>
      <button type="button" className="btn btn-quiet" disabled={pending} onClick={toggleArchived}>
        {member.archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
        {member.archived ? "Restore" : "Archive"}
      </button>
      {!member.archived && <AddFeedbackButton className="btn btn-sun max-lg:hidden" />}
    </div>
  );
}
