"use client";

import { useState, useTransition } from "react";
import { chooseBoard } from "@/lib/jira/actions";
import { FormError } from "../ui";

export function BoardForm({ boards, boardId }: { boards: { id: number; name: string }[]; boardId: number | null }) {
  const [chosen, setChosen] = useState(boardId ? String(boardId) : "");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="board">
      <h2 id="board" className="font-semibold">Board</h2>
      <p className="mt-1.5 mb-4 text-sm text-muted">The board your team runs its sprints on.</p>
      <form
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          start(async () => {
            try {
              const result = await chooseBoard(Number(chosen));
              if (!result.ok) setError(result.error);
            } catch {
              setError("Couldn't read the board. Check your connection and try again.");
            }
          });
        }}
      >
        <select aria-label="Board" required value={chosen} onChange={(e) => setChosen(e.target.value)} className="field sm:max-w-md">
          <option value="" disabled>Choose a board</option>
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {chosen !== String(boardId ?? "") && (
          <button disabled={busy} className="btn btn-sun">{busy ? "Reading the board…" : "Use this board"}</button>
        )}
      </form>
      {error && <div className="mt-4"><FormError>{error}</FormError></div>}
    </section>
  );
}
