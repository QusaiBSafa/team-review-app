// Calendar dates are "YYYY-MM-DD" strings, handled in UTC so they never shift.
const DAY = 86_400_000;

export const isDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

export const toISO = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (iso: string, days: number) =>
  toISO(new Date(Date.parse(iso) + days * DAY));

export const today = () => toISO(new Date());

/** Today on the person's own clock. Only meaningful in the browser. */
export function localToday() {
  const now = new Date();
  return toISO(new Date(now.getTime() - now.getTimezoneOffset() * 60_000));
}

/** The calendar day of a moment in a given time zone. */
export const toLocalISO = (at: Date | number, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);

const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(iso));

export const formatDate = (iso: string) =>
  format(iso, { day: "numeric", month: "short", year: "numeric" });
export const formatDay = (iso: string) => format(iso, { day: "numeric", month: "short" });
export const formatMonth = (iso: string) => format(iso, { month: "long", year: "numeric" });

export type BucketUnit = "day" | "week" | "month";

export const unitFor = (days: number): BucketUnit =>
  days <= 30 ? "day" : days <= 90 ? "week" : "month";

/** First day of the bucket a date falls in. Weeks start on Monday, as in Postgres. */
export function bucketStart(iso: string, unit: BucketUnit) {
  if (unit === "day") return iso;
  if (unit === "month") return `${iso.slice(0, 7)}-01`;
  const weekday = (new Date(iso).getUTCDay() + 6) % 7;
  return addDays(iso, -weekday);
}

export function bucketStarts(from: string, to: string, unit: BucketUnit) {
  const starts: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const start = bucketStart(day, unit);
    if (starts.at(-1) !== start) starts.push(start);
  }
  return starts;
}

export function bucketLabel(start: string, unit: BucketUnit) {
  if (unit === "month") return formatMonth(start);
  return unit === "week" ? `Week of ${formatDay(start)}` : formatDay(start);
}
