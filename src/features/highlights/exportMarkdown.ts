import { invoke } from "@tauri-apps/api/core";
import { byPosition } from "../reader/bookmarks";
import { HIGHLIGHT_COLOR_LABELS } from "./highlightColors";
import type { Highlight } from "./highlightsRepo";
import { formatCount } from "../../lib/format";

export interface ExportBook {
  title: string;
  author: string | null;
}

const NO_CHAPTER = "Tanpa judul bab";

/** Text as Markdown shows it, not as Markdown: emphasis, code, links and HTML are escaped. */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/[\\`*_[\]<>]/gu, (c) => `\\${c}`)
    // A line that would start a heading or a list: "\# …", "\- …", "1\. …".
    .replace(/^(\s*)([#+-])(?=\s|$)/u, "$1\\$2")
    .replace(/^(\s*)(\d+)([.)])(?=\s|$)/u, "$1$2\\$3");
}

/** The highlights of a book in the export's order: by chapter, in reading order. */
function chapters(highlights: readonly Highlight[]): { chapter: string; items: Highlight[] }[] {
  const groups: { chapter: string; items: Highlight[] }[] = [];
  for (const h of byPosition(highlights, (x) => x.cfi_range)) {
    const chapter = h.chapter_title?.trim() || NO_CHAPTER;
    const last = groups[groups.length - 1];
    if (last?.chapter === chapter) last.items.push(h);
    else groups.push({ chapter, items: [h] });
  }
  return groups;
}

/** A note under "Catatan:", its later lines indented so they stay in the list item. */
function noteItem(note: string): string {
  const [first, ...rest] = note.trim().replace(/\r\n?/gu, "\n").split("\n");
  return [`- **Catatan:** ${first}`, ...rest.map((line) => (line.trim() ? `  ${line}` : ""))].join("\n");
}

/**
 * The highlights of a book as Markdown (CLAUDE.md "Highlight & Catatan" > Ekspor): the book's
 * title and author, then per chapter each quote as a blockquote with its color and note.
 * Quotes are escaped (they are the book's text); notes are kept as written, Markdown included.
 */
export function highlightsMarkdown(book: ExportBook, highlights: readonly Highlight[], exportedAt = new Date()): string {
  const date = exportedAt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const out: string[] = [`# ${escapeMarkdown(book.title.trim() || "Tanpa judul")}`, ""];
  if (book.author?.trim()) out.push(`**Penulis:** ${escapeMarkdown(book.author.trim())}`, "");
  out.push(`*${formatCount(highlights.length)} highlight · diekspor ${date}*`, "");
  for (const group of chapters(highlights)) {
    out.push(`## ${escapeMarkdown(group.chapter)}`, "");
    for (const h of group.items) {
      out.push(`> ${escapeMarkdown(h.text.replace(/\s+/gu, " ").trim())}`, "");
      out.push(`- **Warna:** ${HIGHLIGHT_COLOR_LABELS[h.color] ?? h.color}`);
      if (h.note?.trim()) out.push(noteItem(h.note));
      out.push("");
    }
  }
  return `${out.join("\n").trimEnd()}\n`;
}

/** Names Windows reserves for devices: not usable as a file name, with any extension. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/iu;
const MAX_NAME = 120;

/** `<Judul> - Highlight.md`, with only characters every file system accepts. */
export function exportFileName(title: string): string {
  let base = title
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/[<>:"/\\|?*]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/[. ]+$/u, "");
  if (base.length > MAX_NAME) base = base.slice(0, MAX_NAME).replace(/[. ]+$/u, "");
  if (!base || RESERVED.test(base)) base = base ? `_${base}` : "Buku";
  return `${base} - Highlight.md`;
}

/**
 * Asks where to save the book's highlights (the Save dialog opened by the app's Rust side,
 * which writes only there and only a .md file) and saves them. The path written, or null when
 * the user cancelled.
 */
export async function exportHighlights(book: ExportBook, highlights: readonly Highlight[]): Promise<string | null> {
  return invoke<string | null>("export_markdown", {
    defaultName: exportFileName(book.title),
    content: highlightsMarkdown(book, highlights),
  });
}

/** The file name of a path (for "Tersimpan: …"). */
export const baseName = (path: string) => path.split(/[\\/]/u).pop() ?? path;
