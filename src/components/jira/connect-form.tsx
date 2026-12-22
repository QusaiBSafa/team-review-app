"use client";

import { useState, useTransition } from "react";
import { connectJira, disconnectJira } from "@/lib/jira/actions";
import { formatDate } from "@/lib/dates";
import { Modal } from "../modal";
import { FormError } from "../ui";
import { useWorkspace } from "../workspace";

const TOKENS = "https://id.atlassian.com/manage-profile/security/api-tokens";

export type ConnectionSummary = { site: string; email: string; expiresOn: string | null; daysLeft: number | null };

export function ConnectForm({ connection }: { connection: ConnectionSummary | null }) {
  const { notify } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const open = editing || !connection;
  const late = connection?.daysLeft != null && connection.daysLeft <= 14;

  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="connection">
      <h2 id="connection" className="font-semibold">Connection</h2>
      <p className="mt-1.5 text-sm text-muted">
        The app only reads from Jira and never changes anything there. Your token is stored encrypted and isn&apos;t shown again.
      </p>

      {!open && (
        <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-medium wrap-anywhere">{connection.site}</p>
            <p className="text-sm text-muted wrap-anywhere">{connection.email}</p>
            {connection.expiresOn && (
              <p className={`mt-1 text-sm ${late ? "font-medium text-negative-ink" : "text-muted"}`}>
                {connection.daysLeft! < 0 ? "Token expired" : "Token expires"} {formatDate(connection.expiresOn)}
                {late && ". Create a new one in Atlassian, then press Change"}
              </p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(true)}>Change</button>
            <button type="button" className="btn btn-quiet" onClick={() => setLeaving(true)}>Disconnect</button>
          </div>
        </div>
      )}

      {open && (
        <form
          className="mt-5 grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setError("");
            start(async () => {
              try {
                const result = await connectJira({
                  site: String(data.get("site")),
                  email: String(data.get("email")),
                  token: String(data.get("token")),
                  expiresOn: String(data.get("expiresOn")) || null,
                });
                if (!result.ok) return setError(result.error);
                setEditing(false);
                notify("Jira connected");
              } catch {
                setError("Couldn't connect. Check your connection and try again.");
              }
            });
          }}
        >
          <div className="grid gap-5 md:grid-cols-2">
            <label className="grid gap-2 text-sm font-semibold">
              Jira address
              <input name="site" required defaultValue={connection?.site} placeholder="yourcompany.atlassian.net" autoCapitalize="none" spellCheck={false} className="field font-normal" />
            </label>
            <label className="grid gap-2 text-sm font-semibold">
              Your Jira email
              <input name="email" type="email" required defaultValue={connection?.email} className="field font-normal" />
            </label>
            <label className="grid gap-2 text-sm font-semibold">
              API token
              <input name="token" type="password" required autoComplete="off" className="field font-normal" />
            </label>
            <label className="grid gap-2 text-sm font-semibold">
              <span>Token expires on <span className="font-normal text-muted">(optional, for a reminder)</span></span>
              <input name="expiresOn" type="date" className="field font-normal" />
            </label>
          </div>
          <details className="text-sm">
            <summary className="w-fit py-1 font-semibold underline underline-offset-4">How to create a token</summary>
            <ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-muted">
              <li>Open <a href={TOKENS} target="_blank" rel="noreferrer" className="font-medium text-ink underline underline-offset-4">API tokens in your Atlassian account</a>.</li>
              <li>Choose <b className="font-semibold text-ink">Create API token with scopes</b>, then Jira.</li>
              <li>
                Tick these scopes, which only allow reading: <code>read:jira-work</code>, <code>read:jira-user</code>,{" "}
                <code>read:board-scope:jira-software</code>, <code>read:board-scope.admin:jira-software</code>,{" "}
                <code>read:project:jira</code> and <code>read:sprint:jira-software</code>.
              </li>
              <li>Copy the token and paste it above.</li>
            </ol>
            <p className="mt-2 text-muted">
              If Jira refuses that token, use <b className="font-semibold text-ink">Create API token</b> instead. It can do anything your account can, but this app still only reads.
            </p>
          </details>
          <FormError>{error}</FormError>
          <div className="flex gap-2">
            <button disabled={busy} className="btn btn-sun">{busy ? "Connecting…" : connection ? "Save connection" : "Connect"}</button>
            {connection && (
              <button type="button" disabled={busy} className="btn btn-quiet" onClick={() => { setEditing(false); setError(""); }}>Cancel</button>
            )}
          </div>
        </form>
      )}

      {leaving && (
        <Modal title="Disconnect Jira?" onClose={() => setLeaving(false)}>
          <p className="text-muted">
            This removes your token, the Jira settings and the sprint numbers from this app. Nothing changes in Jira, and your feedback stays.
          </p>
          <div className="mt-6 flex gap-2">
            <button
              type="button"
              disabled={busy}
              className="btn btn-ink"
              onClick={() =>
                start(async () => {
                  try {
                    await disconnectJira();
                    setLeaving(false);
                    notify("Jira disconnected");
                  } catch {
                    notify("Couldn't disconnect. Try again.");
                  }
                })
              }
            >
              {busy ? "Disconnecting…" : "Disconnect Jira"}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setLeaving(false)}>Keep it</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
