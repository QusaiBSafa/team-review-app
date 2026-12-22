import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-semibold">This page doesn&apos;t exist</h1>
      <p className="text-muted">The link may be old, or the team member may belong to another account.</p>
      <Link href="/dashboard" className="btn btn-ink mx-auto mt-2">Go to the dashboard</Link>
    </main>
  );
}
