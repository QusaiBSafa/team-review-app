import { TYPE_LABEL, type Entry } from "@/lib/types";

const BYTE_ORDER_MARK = "\ufeff"; // Tells Excel the file is UTF-8, so Arabic opens correctly.

const quote = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** Text people typed. An apostrophe stops a spreadsheet from running it as a formula. */
const userText = (value: string) => quote(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

export function toCsv(entries: Entry[]) {
  const rows = entries.map((entry) => [
    entry.occurredOn,
    userText(entry.memberName),
    TYPE_LABEL[entry.type],
    userText(entry.body),
  ]);
  return BYTE_ORDER_MARK + [["Date", "Team member", "Type", "Feedback"], ...rows].map((row) => `${row.join(",")}\r\n`).join("");
}
