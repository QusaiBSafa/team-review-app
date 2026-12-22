"use client";

import { useState, useTransition } from "react";
import { saveMember } from "@/lib/actions";
import type { Member } from "@/lib/types";

export function MemberForm({
  member,
  onSaved,
}: {
  member?: Member;
  onSaved: (message: string) => void;
}) {
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const name = String(data.get("name"));
        setError("");
        startSaving(async () => {
          try {
            const result = await saveMember(member?.id ?? null, {
              name,
              role: String(data.get("role")),
              startDate: String(data.get("startDate")) || null,
            });
            if (!result.ok) return setError(result.error);
            onSaved(member ? "Changes saved" : `${name.trim()} added to your team`);
          } catch {
            setError("Couldn't save. Check your connection and try again.");
          }
        });
      }}
    >
      <label className="grid gap-2 text-sm font-semibold">
        Name
        <input name="name" dir="auto" required autoFocus maxLength={100} defaultValue={member?.name} autoComplete="off" className="field font-normal" />
      </label>
      <label className="grid gap-2 text-sm font-semibold">
        <span>Role <span className="font-normal text-muted">(optional)</span></span>
        <input name="role" dir="auto" maxLength={100} defaultValue={member?.role} autoComplete="off" className="field font-normal" />
      </label>
      <label className="grid gap-2 text-sm font-semibold sm:max-w-48">
        <span>Start date <span className="font-normal text-muted">(optional)</span></span>
        <input name="startDate" type="date" defaultValue={member?.startDate ?? ""} className="field font-normal" />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-negative-soft px-4 py-3 text-sm font-medium text-negative-ink">
          {error}
        </p>
      )}
      <button disabled={saving} className="btn btn-sun min-h-12 text-base">
        {saving ? "Saving…" : member ? "Save changes" : "Add team member"}
      </button>
    </form>
  );
}
