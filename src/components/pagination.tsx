import Link from "next/link";

export function Pagination({
  page,
  pages,
  href,
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4 text-sm">
      {page > 1 ? <Link href={href(page - 1)} className="btn btn-quiet">Newer</Link> : <span />}
      <span className="text-muted">Page {page} of {pages}</span>
      {page < pages ? <Link href={href(page + 1)} className="btn btn-quiet">Older</Link> : <span />}
    </nav>
  );
}
