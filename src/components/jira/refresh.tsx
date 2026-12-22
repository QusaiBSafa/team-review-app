"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

/** Fetches news from Jira on request, and on its own when the copy is old. */
export function JiraRefresh({ stale, label, error }: { stale: boolean; label: string; error: string | null }) {
  const router = useRouter();
  const [fetching, setFetching] = useState(false);
  const [failure, setFailure] = useState(error);
  const [showing, startTransition] = useTransition();
  const started = useRef(false);
  const busy = fetching || showing;

  const update = useCallback(async () => {
    setFetching(true);
    try {
      const response = await fetch("/api/jira/sync", { method: "POST" });
      const body: { error: string | null } = await response.json();
      setFailure(body.error);
      startTransition(() => router.refresh());
    } catch {
      setFailure("Couldn't update from Jira. Check your connection and try again.");
    }
    setFetching(false);
  }, [router]);

  useEffect(() => {
    if (!stale || started.current) return;
    started.current = true;
    void update();
  }, [stale, update]);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p role={failure && !busy ? "alert" : "status"} className={`text-sm ${failure && !busy ? "font-medium text-negative-ink" : "text-muted"}`}>
        {busy ? "Updating from Jira…" : (failure ?? label)}
      </p>
      <button type="button" disabled={busy} onClick={update} className="btn btn-quiet">
        <RefreshCw className={`size-4 ${busy ? "motion-safe:animate-spin" : ""}`} aria-hidden /> Refresh
      </button>
    </div>
  );
}
