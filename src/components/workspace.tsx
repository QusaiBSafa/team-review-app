"use client";

import { Check, Plus, UserPlus } from "lucide-react";
import { useParams } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Entry, Member } from "@/lib/types";
import { FeedbackForm } from "./feedback-form";
import { MemberForm } from "./member-form";
import { Modal } from "./modal";

type Open =
  | { kind: "feedback"; memberId?: string; entry?: Entry }
  | { kind: "member"; member?: Member };

type Workspace = { open: (what: Open) => void; notify: (message: string) => void };

const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const workspace = use(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return workspace;
}

/** Holds the add/edit windows, so they open on top of any screen. */
export function WorkspaceProvider({ members, children }: { members: Member[]; children: ReactNode }) {
  const [current, setCurrent] = useState<Open | null>(null);
  const [toast, setToast] = useState<{ message: string } | null>(null);

  const open = useCallback((what: Open) => setCurrent(what), []);
  const notify = useCallback((message: string) => setToast({ message }), []);
  const workspace = useMemo(() => ({ open, notify }), [open, notify]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const close = () => setCurrent(null);
  const saved = (message: string) => {
    close();
    notify(message);
  };

  return (
    <WorkspaceContext value={workspace}>
      {children}
      {current?.kind === "feedback" && (
        <Modal title={current.entry ? "Edit feedback" : "Add feedback"} onClose={close}>
          <FeedbackForm members={members} memberId={current.memberId} entry={current.entry} onSaved={saved} />
        </Modal>
      )}
      {current?.kind === "member" && (
        <Modal title={current.member ? "Edit team member" : "Add a team member"} onClose={close}>
          <MemberForm member={current.member} onSaved={saved} />
        </Modal>
      )}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-24 z-20 flex justify-center lg:bottom-8"
      >
        {toast && (
          <p className="flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-medium text-white shadow-lift">
            <Check className="size-4 text-sun" aria-hidden /> <bdi>{toast.message}</bdi>
          </p>
        )}
      </div>
    </WorkspaceContext>
  );
}

/** Without a memberId, picks the person whose page is open, if any. */
export function AddFeedbackButton({
  memberId,
  className = "btn btn-sun",
  label = "Add feedback",
  about,
}: {
  memberId?: string;
  className?: string;
  label?: string;
  about?: string;
}) {
  const { open } = useWorkspace();
  const { id } = useParams<{ id?: string }>();
  return (
    <button
      type="button"
      className={className}
      aria-label={about ? `Add feedback for ${about}` : undefined}
      onClick={() => open({ kind: "feedback", memberId: memberId ?? id })}
    >
      <Plus className="size-4" strokeWidth={2.75} aria-hidden /> {label}
    </button>
  );
}

export function AddMemberButton({ className = "btn btn-quiet" }: { className?: string }) {
  const { open } = useWorkspace();
  return (
    <button type="button" className={className} onClick={() => open({ kind: "member" })}>
      <UserPlus className="size-4" aria-hidden /> Add member
    </button>
  );
}
