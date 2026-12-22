import type { NextRequest } from "next/server";
import { daysBetween, isDate, today } from "@/lib/dates";
import { toCsv } from "@/lib/export/csv";
import { toPdf } from "@/lib/export/pdf";
import { getAllEntries, getMember, parseFilters } from "@/lib/queries";
import { getUser } from "@/lib/session";
import { FEEDBACK_TYPES } from "@/lib/types";

const CONTENT_TYPE = { pdf: "application/pdf", csv: "text/csv; charset=utf-8" };
const PRIVATE = { "Cache-Control": "private, no-store" };

const refuse = (status: number, message: string) => new Response(message, { status, headers: PRIVATE });

/** The lead's own calendar day, which is at most one day away from the server's. */
const exportDate = (sent: string | null) =>
  isDate(sent) && Math.abs(daysBetween(today(), sent)) <= 1 ? sent : today();

/** Names a download after a person, in any script, with a plain fallback for old clients. */
function attachment(name: string | undefined, date: string, extension: string) {
  const tidy = (value: string) => value.replace(/[\s.-]+/g, "-").replace(/^-|-$/g, "");
  // Control and direction characters, and the ones Windows and macOS refuse.
  const safe = tidy((name ?? "team").replace(/[\p{C}\p{Zl}\p{Zp}"%*/:<>?\\|]/gu, " "));
  const full = tidy(Array.from(safe).slice(0, 50).join("")) || "member";
  const plain = tidy(full.normalize("NFKD").replace(/[^\w -]/g, "")) || "member";
  const file = (who: string) => `feedback-${who}-${date}.${extension}`;
  const encoded = encodeURIComponent(file(full)).replace(/['()*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${file(plain)}"; filename*=UTF-8''${encoded}`;
}

/** Downloads everything that matches the filters of the All feedback page. */
export async function GET({ nextUrl: { searchParams } }: NextRequest) {
  if (!(await getUser())) return refuse(401, "Log in to export feedback.");

  const format = searchParams.get("format");
  if (format !== "pdf" && format !== "csv") return refuse(400, "Choose pdf or csv.");

  const filters = parseFilters(Object.fromEntries(searchParams));
  const [entries, member] = await Promise.all([
    getAllEntries(filters),
    filters.memberId ? getMember(filters.memberId) : undefined,
  ]);
  if (entries.length === 0) return refuse(404, "Nothing matches these filters.");

  const sections = FEEDBACK_TYPES.map((type) => ({
    type,
    entries: entries.filter((entry) => entry.type === type),
  }));
  const date = exportDate(searchParams.get("date"));
  const body =
    format === "csv"
      ? toCsv(sections.flatMap((section) => section.entries))
      : await toPdf({
          // Notes only appear when there are some. The other two always do, unless one was asked for.
          sections: sections.filter(({ type, entries }) =>
            filters.type ? type === filters.type : type !== "note" || entries.length > 0,
          ),
          filters,
          member,
          date,
        });

  return new Response(body, {
    headers: {
      ...PRIVATE,
      "Content-Type": CONTENT_TYPE[format],
      "Content-Disposition": attachment(member?.name, date, format),
    },
  });
}
