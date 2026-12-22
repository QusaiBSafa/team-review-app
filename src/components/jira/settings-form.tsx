"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { saveJiraSettings } from "@/lib/jira/actions";
import { MEANINGS, type Meaning } from "@/lib/jira/stats";
import { FormError } from "../ui";
import { AddMemberButton, useWorkspace } from "../workspace";

const MEANING_LABEL: Record<Meaning, string> = {
  todo: "Not started",
  progress: "In progress",
  qa: "QA",
  done: "Done",
};
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Panel({ id, title, about, children }: { id: string; title: string; about: string; children: ReactNode }) {
  return (
    <section className="panel min-w-0 p-5 sm:p-7" aria-labelledby={id}>
      <h2 id={id} className="font-semibold">{title}</h2>
      <p className="mt-1.5 mb-4 text-sm text-muted">{about}</p>
      {children}
    </section>
  );
}

function Tick({ name, value, label, on }: { name: string; value: string | number; label: string; on: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" name={name} value={value} defaultChecked={on} className="size-5 accent-ink" />
      <bdi>{label}</bdi>
    </label>
  );
}

const row = "grid grid-cols-2 items-center gap-3 text-sm";

export function SettingsForm({
  columns,
  ticketTypes,
  countedTypes,
  people,
  members,
  workDays,
  warnDays,
  ready,
}: {
  columns: { name: string; meaning: Meaning }[];
  ticketTypes: string[];
  countedTypes: string[];
  people: { id: string; name: string }[];
  members: { id: string; name: string; accountId: string | null }[];
  workDays: number[];
  warnDays: number;
  ready: boolean;
}) {
  const router = useRouter();
  const { notify } = useWorkspace();
  const [error, setError] = useState("");
  const [saving, start] = useTransition();

  return (
    <form
      className="grid grid-cols-[minmax(0,1fr)] gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError("");
        start(async () => {
          try {
            const result = await saveJiraSettings({
              meanings: data.getAll("meaning") as Meaning[],
              countedTypes: data.getAll("type").map(String),
              accounts: members.map((m) => ({
                memberId: m.id,
                accountId: String(data.get(`account-${m.id}`) ?? "") || null,
              })),
              workDays: data.getAll("day").map(Number),
              warnDays: Number(data.get("warnDays") || NaN),
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            });
            if (!result.ok) return setError(result.error);
            notify("Jira settings saved");
            if (!ready) router.push("/dashboard");
          } catch {
            setError("Couldn't save. Check your connection and try again.");
          }
        });
      }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Panel id="columns" title="Board columns" about="Say what each column on your board means.">
          <div className="grid gap-3">
            {columns.map((c, i) => (
              <label key={i} className={row}>
                <bdi className="wrap-anywhere">{c.name}</bdi>
                <select name="meaning" defaultValue={c.meaning} className="field">
                  {MEANINGS.map((m) => <option key={m} value={m}>{MEANING_LABEL[m]}</option>)}
                </select>
              </label>
            ))}
          </div>
        </Panel>
        <Panel id="accounts" title="People" about="Match each team member to their Jira account. Matching names are filled in for you.">
          {members.length === 0 && <AddMemberButton />}
          <div className="grid gap-3">
            {members.map((m) => (
              <label key={m.id} className={row}>
                <span className="wrap-anywhere"><bdi>{m.name}</bdi></span>
                <select name={`account-${m.id}`} defaultValue={m.accountId ?? ""} className="field">
                  <option value="">No Jira account</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            ))}
          </div>
        </Panel>
      </div>
      <Panel
        id="types"
        title="Work that counts"
        about="Choose which ticket types count as developer work. Unticked types are left out of every number, time and warning."
      >
        <fieldset className="flex flex-wrap gap-x-7">
          <legend className="sr-only">Ticket types</legend>
          {ticketTypes.map((t) => <Tick key={t} name="type" value={t} label={t} on={countedTypes.includes(t)} />)}
        </fieldset>
      </Panel>
      <Panel id="time" title="Time and warnings" about="Time counts only on working days, all day long.">
        <div className="flex flex-wrap gap-x-12 gap-y-5">
          <fieldset>
            <legend className="text-sm font-semibold">Working days</legend>
            <div className="mt-1 flex flex-wrap gap-x-5">
              {DAYS.map((d, i) => <Tick key={d} name="day" value={i} label={d} on={workDays.includes(i)} />)}
            </div>
          </fieldset>
          <label className="grid content-start gap-2 text-sm font-semibold">
            Warn after
            <span className="flex items-center gap-2.5 font-normal">
              <input name="warnDays" type="number" min="0.5" max="60" step="0.5" required defaultValue={warnDays} className="field w-20" />
              working days in progress
            </span>
          </label>
        </div>
      </Panel>
      <FormError>{error}</FormError>
      <button disabled={saving} className="btn btn-sun w-fit">
        {saving ? "Saving…" : ready ? "Save changes" : "Save and open the dashboard"}
      </button>
    </form>
  );
}
