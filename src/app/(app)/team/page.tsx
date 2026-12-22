import type { Metadata } from "next";
import Link from "next/link";
import { CountLine } from "@/components/counts";
import { Avatar } from "@/components/ui";
import { AddFeedbackButton, AddMemberButton } from "@/components/workspace";
import { formatDate } from "@/lib/dates";
import { getMembers, getTeamSummary, periodStart } from "@/lib/queries";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const [team, members] = await Promise.all([getTeamSummary(periodStart(90)), getMembers()]);
  const archived = members.filter((m) => m.archived);

  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Team</h1>
          <p className="mt-1 text-sm text-muted">Totals cover the last 90 days</p>
        </div>
        <AddMemberButton />
      </div>

      {team.length === 0 ? (
        <p className="panel px-6 py-14 text-center text-muted">
          No one on your team yet. Add the first person you lead.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {team.map((m) => (
            <li key={m.id} className="panel relative flex flex-col p-5 transition-colors hover:border-muted">
              <div className="flex items-center gap-3.5">
                <Avatar name={m.name} className="size-12" />
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">
                    {/* The link covers the whole card. */}
                    <Link href={`/team/${m.id}`} className="after:absolute after:inset-0 after:rounded-2xl">
                      <bdi>{m.name}</bdi>
                    </Link>
                  </h2>
                  {m.role && <p className="truncate text-sm text-muted"><bdi>{m.role}</bdi></p>}
                </div>
              </div>
              <div className="mt-5 mb-4"><CountLine counts={m.counts} /></div>
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3">
                <p className="text-sm text-muted">{m.lastOn ? `Last on ${formatDate(m.lastOn)}` : "No feedback yet"}</p>
                <AddFeedbackButton memberId={m.id} about={m.name} label="Add" className="btn btn-quiet relative px-3" />
              </div>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <details className="mt-8">
          <summary className="w-fit py-2 text-sm font-semibold text-muted hover:text-ink">
            Archived ({archived.length})
          </summary>
          <ul className="panel mt-2 divide-y divide-line px-5">
            {archived.map((m) => (
              <li key={m.id}>
                <Link href={`/team/${m.id}`} className="flex min-h-14 items-center gap-3 font-medium underline-offset-4 hover:underline">
                  <Avatar name={m.name} className="size-8 text-xs" /> <bdi>{m.name}</bdi>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
