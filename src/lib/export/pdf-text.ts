// PDFKit shapes letters but knows nothing about reading direction or mixed lines.
// This lays out Arabic, English and mixed paragraphs the way a browser would.
import "server-only";
import bidiFactory from "bidi-js";

const bidi = bidiFactory();

export type Direction = "ltr" | "rtl";
export type TextStyle = { font: string; size: number };

/** One stretch of glyphs, in the order it is drawn from left to right. */
type Piece = { text: string; font: string; width: number };
export type Line = { pieces: Piece[]; width: number; style: TextStyle; direction: Direction };

/** Stands in for characters the fonts can't draw, such as emoji. */
export const MISSING = "□";
/** The only font that has the MISSING box. */
const MISSING_FONT = "display";

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const split = (text: string) => Array.from(graphemes.segment(text), (part) => part.segment);

// They steer direction, wrapping or emoji style, and have no shape of their own.
const INVISIBLE = /[\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufe00-\ufe0f\ufeff]/g;
const JOINERS = /[\u200c\u200d]/g;

/** The direction of the first letter that has one, like dir="auto" on the page. */
function directionOf(text: string): Direction {
  for (const char of text) {
    const type = bidi.getBidiCharTypeName(char);
    if (type === "L") return "ltr";
    if (type === "R" || type === "AL") return "rtl";
  }
  return "ltr";
}

/** Keeps other people's text from reordering the sentence it is placed in. */
export const isolate = (text: string) => `\u2068${text}\u2069`;

type FontInternals = {
  _font: {
    font: {
      hasGlyphForCodePoint(codePoint: number): boolean;
      layout(text: string): { direction: Direction };
    };
  };
};

export class TextLayout {
  /** True once a character had to be replaced with the MISSING box. */
  replaced = false;

  /** Shaping is the slow part, and words repeat. */
  private shaped = new Map<string, Piece>();

  constructor(private doc: PDFKit.PDFDocument) {}

  /** The font in use. PDFKit does not expose it in its types. */
  private get font() {
    return (this.doc as unknown as FontInternals)._font.font;
  }

  private canDraw(text: string) {
    const visible = text.replace(INVISIBLE, "").replace(JOINERS, "");
    return Array.from(visible).every((char) => this.font.hasGlyphForCodePoint(char.codePointAt(0)!));
  }

  /** Swaps anything the current font can't draw for the closest thing it can. */
  private drawable(text: string) {
    if (/^[\x20-\x7e]*$/.test(text)) return text;
    return split(text.normalize("NFC"))
      .map((cluster) => {
        if (cluster === MISSING || this.canDraw(cluster)) return cluster;
        // Styled letters and ligatures often have a plain form.
        const plain = cluster.normalize("NFKC");
        if (this.canDraw(plain)) return plain;
        // A rare accent is worth losing to keep its letter.
        const bare = cluster.replace(/\p{M}/gu, "");
        if (bare && this.canDraw(bare)) return bare;
        this.replaced = true;
        return MISSING;
      })
      .join("");
  }

  private piece(text: string, { font, size }: TextStyle, direction: Direction): Piece {
    if (text === MISSING) font = MISSING_FONT;
    this.doc.font(font);
    const key = `${font} ${size} ${direction} ${text}`;
    const known = this.shaped.get(key);
    if (known) return known;
    // The font engine picks a direction from the script. Digits and punctuation
    // have none, so turn them around here when they sit in a run of the other kind.
    const drawn = this.font.layout(text).direction === direction ? text : split(text).reverse().join("");
    const piece = { text: drawn, font, width: this.doc.widthOfString(drawn) };
    this.shaped.set(key, piece);
    return piece;
  }

  /** Turns part of a paragraph into pieces, ordered by the Unicode bidi rules. */
  private pieces(text: string, levels: Uint8Array, start: number, end: number, style: TextStyle) {
    const runs: { level: number; start: number; end: number }[] = [];
    for (let i = start; i < end; i++) {
      const run = runs.at(-1);
      if (run?.level === levels[i]) run.end = i + 1;
      else runs.push({ level: levels[i], start: i, end: i + 1 });
    }
    for (let level = Math.max(0, ...runs.map((run) => run.level)); level > 0; level--) {
      for (let from = 0; from < runs.length; from++) {
        if (runs[from].level < level) continue;
        let to = from;
        while (to < runs.length && runs[to].level >= level) to++;
        runs.splice(from, to - from, ...runs.slice(from, to).reverse());
        from = to;
      }
    }
    return runs.flatMap((run) => {
      const rtl = run.level % 2 === 1;
      let content = text.slice(run.start, run.end);
      if (rtl) content = Array.from(content, (char) => bidi.getMirroredCharacter(char) ?? char).join("");
      const parts = content.replace(INVISIBLE, "").split(rtl ? /( |□)/ : /(□)/).filter(Boolean);
      if (rtl) parts.reverse();
      return parts.map((part) => this.piece(part, style, rtl ? "rtl" : "ltr"));
    });
  }

  /**
   * Wraps text to a width. Line breaks in the text are kept, and each paragraph gets
   * its own direction unless one is given.
   */
  wrap(text: string, style: TextStyle, width: number, fixed?: Direction): Line[] {
    const main = directionOf(text);
    this.doc.font(style.font).fontSize(style.size);
    const lines: Line[] = [];

    for (const raw of text.split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/)) {
      this.doc.font(style.font);
      // The page collapses repeated spaces too.
      const paragraph = this.drawable(raw.replace(/[ \t]+/g, " ").trim().replace(/\p{Cc}/gu, ""));
      // In an Arabic note, a line that opens with an English word is still an Arabic line.
      const direction = fixed ?? (main === "rtl" && /\p{Script=Arabic}/u.test(raw) ? "rtl" : directionOf(raw));
      const { levels } = bidi.getEmbeddingLevels(paragraph, direction);
      const measure = (start: number, end: number) =>
        this.pieces(paragraph, levels, start, end, style).reduce((sum, piece) => sum + piece.width, 0);
      const push = (start: number, end: number) => {
        const pieces = this.pieces(paragraph, levels, start, end, style);
        lines.push({ pieces, width: pieces.reduce((sum, piece) => sum + piece.width, 0), style, direction });
      };
      const space = this.doc.font(style.font).widthOfString(" ");

      let lineStart = 0;
      let lineEnd = 0;
      let used = 0;
      let at = 0;
      for (const word of paragraph.split(" ")) {
        const wordEnd = at + word.length;
        const wordWidth = measure(at, wordEnd);
        if (lineEnd > lineStart && used + space + wordWidth > width) {
          push(lineStart, lineEnd);
          lineStart = at;
          used = 0;
        } else if (lineEnd > lineStart) {
          used += space;
        }
        // A link or an unbroken string longer than the line: break it between letters.
        // Joined letters change width, so whole stretches are measured, not single letters.
        let rest = wordWidth > width ? split(word) : [];
        while (rest.length > 1 && measure(lineStart, wordEnd) > width) {
          const fits = (count: number) => measure(lineStart, lineStart + rest.slice(0, count).join("").length) <= width;
          let count = 1;
          while (count * 2 < rest.length && fits(count * 2)) count *= 2;
          for (let step = count; step >= 1; step = Math.floor(step / 2)) {
            if (count + step < rest.length && fits(count + step)) count += step;
          }
          const end = lineStart + rest.slice(0, count).join("").length;
          push(lineStart, end);
          lineStart = end;
          rest = rest.slice(count);
        }
        used += wordWidth > width ? measure(lineStart, wordEnd) : wordWidth;
        lineEnd = wordEnd;
        at = wordEnd + 1;
      }
      push(lineStart, lineEnd);
    }
    return lines;
  }

  /** Draws a line with its baseline at y. */
  draw(line: Line, x: number, y: number, color: string) {
    this.doc.fontSize(line.style.size).fillColor(color);
    for (const { text, font, width } of line.pieces) {
      if (text !== " ") {
        this.doc.font(font).text(text, x, y, { lineBreak: false, baseline: "alphabetic" });
      }
      x += width;
    }
  }
}
