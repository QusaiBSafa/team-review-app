"use client";

import { useState, useTransition } from "react";
import { addFeedback, updateFeedback } from "@/lib/actions";
import { localToday } from "@/lib/dates";
import { FEEDBACK_TYPES, TYPE_LABEL, type Entry, type FeedbackType, type Member } from "@/lib/types";
import { Avatar, TYPE_STYLE } from "./ui";

const MAX_CHIPS = 8;

export function FeedbackForm({
  members,
  memberId: initialMember,
  entry,
  onSaved,
}: {
  members: Member[];
  memberId?: string;
  entry?: Entry;
  onSaved: (message: string) => void;
}) {
  const [memberId, setMemberId] = useState(
    entry?.memberId ??
      members.find((m) => m.id === initialMember || members.length === 1)?.id ??
      "",
  );
  const [type, setType] = useState<FeedbackType>(entry?.type ?? "positive");
  const [body, setBody] = useState(entry?.body ?? "");
  const [occurredOn, setOccurredOn] = useState(entry?.occurredOn ?? localToday());
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();

  function save() {
    if (!memberId) return setError("Choose who this is about.");
    if (!body.trim()) return setError("Write a short note first.");
    setError("");
    startSaving(async () => {
      try {
        const input = { type, body, occurredOn };
        const result = entry ? await updateFeedback(entry.id, input) : await addFeedback(memberId, input);
        if (!result.ok) return setError(result.error);
        const name = entry?.memberName ?? members.find((m) => m.id === memberId)?.name;
        onSaved(entry ? "Changes saved" : `Feedback saved for ${name}`);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          if (!saving) save();
        }
      }}
    >
      {entry ? (
        <p className="flex items-center gap-2.5 font-medium">
          <Avatar name={entry.memberName} className="size-8 text-xs" />
          <bdi>{entry.memberName}</bdi>
        </p>
      ) : members.length <= MAX_CHIPS ? (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Who is it about?</legend>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <label
                key={m.id}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line py-1 pr-4 pl-1.5 text-sm font-medium hover:border-muted has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="member"
                  className="sr-only"
                  checked={memberId === m.id}
                  onChange={() => setMemberId(m.id)}
                />
                <Avatar name={m.name} className="size-8 text-xs" />
                <bdi>{m.name}</bdi>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <label className="grid gap-2 text-sm font-semibold">
          Who is it about?
          <select className="field font-normal" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="" disabled>Choose a team member</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">What kind?</legend>
        <div className="grid grid-cols-3 gap-2">
          {FEEDBACK_TYPES.map((value) => {
            const { icon: Icon, solid, soft } = TYPE_STYLE[value];
            const active = type === value;
            return (
              <label
                key={value}
                className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${active ? `${solid} text-white` : soft}`}
              >
                <input
                  type="radio"
                  name="type"
                  className="sr-only"
                  checked={active}
                  onChange={() => setType(value)}
                />
                <Icon className="size-4" strokeWidth={3} aria-hidden />
                {TYPE_LABEL[value]}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-2">
        <label htmlFor="feedback-body" className="text-sm font-semibold">What happened?</label>
        <textarea
          id="feedback-body"
          dir="auto"
          autoFocus
          rows={4}
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-describedby="feedback-hint"
          className="field resize-y py-3 leading-relaxed"
        />
        <p id="feedback-hint" className="text-sm text-muted">
          Try three parts: the situation, what they did, and the effect it had.
        </p>
      </div>

      <label className="grid gap-2 text-sm font-semibold sm:max-w-48">
        When?
        <input
          type="date"
          required
          max={localToday()}
          value={occurredOn}
          onChange={(e) => setOccurredOn(e.target.value)}
          className="field font-normal"
        />
      </label>

      {error && (
        <p role="alert" className="rounded-xl bg-negative-soft px-4 py-3 text-sm font-medium text-negative-ink">
          {error}
        </p>
      )}
      <button disabled={saving} className="btn btn-sun min-h-12 text-base">
        {saving ? "Saving…" : entry ? "Save changes" : "Save feedback"}
      </button>
    </form>
  );
}
