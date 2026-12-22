import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatDate } from "@/lib/dates";
import type { Filters } from "@/lib/queries";
import { TYPE_LABEL, type Entry, type FeedbackType, type Member } from "@/lib/types";
import { isolate, MISSING, TextLayout, type Line, type TextStyle } from "./pdf-text";

const FONTS = {
  body: "IBMPlexSansArabic-Regular.ttf",
  bold: "IBMPlexSansArabic-SemiBold.ttf",
  display: "Alexandria-SemiBold.ttf",
};

const readFonts = () =>
  Promise.all(
    Object.entries(FONTS).map(
      async ([name, file]) => [name, await readFile(path.join(process.cwd(), "src/assets/fonts", file))] as const,
    ),
  );
let fonts: ReturnType<typeof readFonts> | undefined;

// The same values as the colour tokens in globals.css.
const INK = "#14213d";
const MUTED = "#56617a";
const LINE = "#dce1ea";
const SECTION: Record<FeedbackType, { title: string; solid: string; ink: string }> = {
  positive: { title: "Positive feedback", solid: "#0e8a6d", ink: "#08634e" },
  negative: { title: "Negative feedback", solid: "#d9542b", ink: "#9c3413" },
  note: { title: "Notes", solid: "#6b7690", ink: "#46506a" },
};

const MARGIN = 48;
const LABEL_WIDTH = 88; // Dates, and the labels under the title.
const LEADING = 17;
const BODY: TextStyle = { font: "body", size: 10.5 };
const BOLD: TextStyle = { font: "bold", size: 10.5 };
const SMALL: TextStyle = { font: "body", size: 8.5 };

export type Section = { type: FeedbackType; entries: Entry[] };

function period({ from, to }: Filters) {
  if (from && to) return `${formatDate(from)} to ${formatDate(to)}`;
  if (from) return `From ${formatDate(from)}`;
  return to ? `Until ${formatDate(to)}` : "All dates";
}

export async function toPdf({
  sections,
  filters,
  member,
  date,
}: {
  sections: Section[];
  filters: Filters;
  member?: Member;
  date: string;
}): Promise<Buffer<ArrayBuffer>> {
  fonts ??= readFonts();
  const files = await fonts.catch((error) => {
    fonts = undefined;
    throw error;
  });

  const title = member ? `Feedback for ${isolate(member.name)}` : "Team feedback";
  const doc = new PDFDocument({
    size: "A4",
    margin: 0, // Positions are set by hand below.
    bufferPages: true,
    lang: "en",
    displayTitle: true,
    info: { Title: member ? `Feedback for ${member.name}` : title, Creator: "Team Review" },
  });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer<ArrayBuffer>>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  for (const [name, file] of files) doc.registerFont(name, file);

  const text = new TextLayout(doc);
  const width = doc.page.width - MARGIN * 2;
  const right = MARGIN + width;
  const bottom = doc.page.height - 64;
  const textX = MARGIN + LABEL_WIDTH;
  const textWidth = width - LABEL_WIDTH;
  let y = MARGIN;

  const rule = () => doc.moveTo(MARGIN, y).lineTo(right, y).lineWidth(0.75).strokeColor(LINE).stroke();
  const write = (value: string, style: TextStyle, x: number, baseline: number, color: string) => {
    const [line] = text.wrap(value, style, width);
    text.draw(line, x, baseline, color);
    return line.width;
  };

  /** The app's coloured square with +, − or =, so the type also reads in black and white. */
  const mark = (type: FeedbackType, top: number, size: number) => {
    const [x, middle, arm] = [MARGIN + size / 2, top + size / 2, size * 0.26];
    doc.roundedRect(MARGIN, top, size, size, size * 0.28).fill(SECTION[type].solid);
    doc.lineWidth(size * 0.12).lineCap("round").strokeColor("#fff");
    for (const offset of type === "note" ? [-size * 0.12, size * 0.12] : [0]) {
      doc.moveTo(x - arm, middle + offset).lineTo(x + arm, middle + offset).stroke();
    }
    if (type === "positive") doc.moveTo(x, middle - arm).lineTo(x, middle + arm).stroke();
    doc.lineCap("butt");
  };

  const nextPage = (type: FeedbackType) => {
    doc.addPage();
    y = MARGIN;
    mark(type, y, 12);
    write(`${SECTION[type].title}, continued`, SMALL, MARGIN + 18, y + 9, SECTION[type].ink);
    y += 24;
    rule();
    y += 12;
  };

  const drawTitle = () => {
    for (const line of text.wrap(title, { font: "display", size: 21 }, width, "ltr")) {
      text.draw(line, MARGIN, y + 20, INK);
      y += 30;
    }
    if (member?.role) {
      for (const line of text.wrap(member.role, { font: "body", size: 12 }, width)) {
        text.draw(line, MARGIN, y + 11, MUTED);
        y += 19;
      }
    }
    y += 10;
    const details = [
      ["Period", period(filters)],
      ["Type", filters.type && TYPE_LABEL[filters.type]],
      ["Search", filters.search && `“${isolate(filters.search)}”`],
      ["Exported", formatDate(date)],
    ];
    for (const [label, value] of details) {
      if (!label || !value) continue;
      write(label, BODY, MARGIN, y + 11, MUTED);
      for (const line of text.wrap(value, BODY, textWidth, "ltr")) {
        text.draw(line, textX, y + 11, INK);
        y += LEADING;
      }
    }
    y += 24;
  };

  const drawHeading = (type: FeedbackType, count: number) => {
    const { title, ink } = SECTION[type];
    mark(type, y, 18);
    const titleWidth = write(title, { font: "display", size: 14 }, MARGIN + 27, y + 14, ink);
    write(count === 1 ? "1 entry" : `${count} entries`, BODY, MARGIN + 27 + titleWidth + 10, y + 14, MUTED);
    y += 28;
    rule();
    y += 12;
  };

  const layOut = (entry: Entry) => {
    const body = text.wrap(entry.body, BODY, textWidth);
    // A name sits on the same side as the text under it.
    const name = member ? [] : text.wrap(entry.memberName, BOLD, textWidth);
    const lines = [...name.map((line) => ({ ...line, direction: body[0].direction })), ...body];
    // The date, and any name, stay with the first two lines of the text, or three if that is all.
    const lead = name.length + 2;
    return { entry, lines, lead: lines.length <= lead + 1 ? lines.length : lead };
  };

  const drawEntry = ({ entry, lines, lead }: ReturnType<typeof layOut>) => {
    let rest: Line[] = lines;
    while (rest.length > 0) {
      const first = rest === lines;
      const room = Math.floor((bottom - y) / LEADING);
      let take = Math.min(room, rest.length);
      if (rest.length - take === 1) take--; // Never leave one line alone on the next page.
      if (take < (first ? lead : Math.min(2, rest.length))) {
        nextPage(entry.type);
        continue;
      }
      write(formatDate(entry.occurredOn), BODY, MARGIN, y + 11, INK);
      if (!first) write("continued", SMALL, MARGIN, y + 11 + 13, MUTED);
      for (const line of rest.slice(0, take)) {
        text.draw(line, line.direction === "rtl" ? right - line.width : textX, y + 11, INK);
        y += LEADING;
      }
      rest = rest.slice(take);
      while (rest[0]?.pieces.length === 0) rest = rest.slice(1); // A page doesn't open with a blank line.
      if (rest.length > 0) nextPage(entry.type);
    }
  };

  drawTitle();
  for (const { type, entries } of sections) {
    const [first, ...others] = entries;
    const opening = first && layOut(first);
    // Keep the heading with the start of its first entry.
    if (y + 40 + (opening?.lead ?? 1) * LEADING > bottom) {
      doc.addPage();
      y = MARGIN;
    }
    drawHeading(type, entries.length);
    if (opening) drawEntry(opening);
    else {
      write("None in this selection", BODY, MARGIN, y + 11, MUTED);
      y += LEADING;
    }
    for (const entry of others) {
      y += 9;
      const next = layOut(entry);
      if (y + 9 + next.lead * LEADING > bottom) nextPage(type);
      else {
        rule();
        y += 9;
      }
      drawEntry(next);
    }
    y += 30;
  }
  if (text.replaced) {
    if (y + LEADING > bottom) {
      doc.addPage();
      y = MARGIN;
    }
    const note = `${MISSING} stands for a character this PDF can't show, such as an emoji. The CSV export keeps it.`;
    write(note, SMALL, MARGIN, y + 9, MUTED);
  }

  const { count } = doc.bufferedPageRange();
  for (let page = 0; page < count; page++) {
    doc.switchToPage(page);
    const baseline = doc.page.height - 34;
    const [name] = text.wrap(title, SMALL, width - 100, "ltr");
    text.draw(name, MARGIN, baseline, MUTED);
    const [number] = text.wrap(`Page ${page + 1} of ${count}`, SMALL, 100);
    text.draw(number, right - number.width, baseline, MUTED);
  }
  doc.end();
  return finished;
}
