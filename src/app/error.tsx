"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-semibold">This page couldn&apos;t load</h1>
      <p className="text-muted">Your saved feedback is safe. Try loading the page again.</p>
      <button onClick={reset} className="btn btn-ink mx-auto mt-2">Try again</button>
    </main>
  );
}
