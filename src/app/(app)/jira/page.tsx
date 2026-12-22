import type { Metadata } from "next";
import { BoardForm } from "@/components/jira/board-form";
import { ConnectForm } from "@/components/jira/connect-form";
import { SettingsForm } from "@/components/jira/settings-form";
import { daysBetween, today } from "@/lib/dates";
import { getJira } from "@/lib/jira/queries";
import { getMembers } from "@/lib/queries";

export const metadata: Metadata = { title: "Jira" };

// Large Jira sites can take a while to list their boards and people.
export const maxDuration = 60;

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export default async function JiraPage() {
  const [jira, all] = await Promise.all([getJira(), getMembers()]);
  const members = all.filter((m) => !m.archived);
  const taken = new Set(members.flatMap((m) => m.jiraAccountId ?? []));

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold sm:text-3xl">Jira</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <ConnectForm
          connection={
            jira && {
              site: jira.site,
              email: jira.email,
              expiresOn: jira.tokenExpiresOn,
              daysLeft: jira.tokenExpiresOn ? daysBetween(today(), jira.tokenExpiresOn) : null,
            }
          }
        />
        {jira && <BoardForm key={jira.boardId} boards={jira.boards} boardId={jira.boardId} />}
        {jira?.boardId && (
          <SettingsForm
            // Starts over when the connection or board changes.
            key={`${jira.site} ${jira.boardId} ${jira.columns.map((c) => c.name).join()}`}
            columns={jira.columns.map(({ name, meaning }) => ({ name, meaning }))}
            ticketTypes={jira.ticketTypes}
            countedTypes={jira.countedTypes}
            people={jira.people}
            members={members.map((m) => ({
              id: m.id,
              name: m.name,
              // Until the settings are saved once, fill in accounts with the same name.
              accountId:
                m.jiraAccountId ??
                (jira.readyAt
                  ? null
                  : (jira.people.find((p) => sameName(p.name, m.name) && !taken.has(p.id))?.id ?? null)),
            }))}
            workDays={jira.workDays}
            warnDays={jira.warnDays}
            ready={jira.readyAt !== null}
          />
        )}
      </div>
    </>
  );
}
