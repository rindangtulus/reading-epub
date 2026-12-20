import { getDb } from "../../lib/db";

export type VocabStatus = "new" | "learning" | "known";

export const VOCAB_STATUSES: readonly VocabStatus[] = ["new", "learning", "known"];

export const VOCAB_STATUS_LABELS: Readonly<Record<VocabStatus, string>> = {
  new: "Baru",
  learning: "Sedang dipelajari",
  known: "Hafal",
};

export const isVocabStatus = (v: unknown): v is VocabStatus =>
  typeof v === "string" && (VOCAB_STATUSES as readonly string[]).includes(v);

/** A row of `vocab` (src-tauri/migrations/0005_vocab.sql) with how many contexts it has. */
export interface VocabWord {
  id: number;
  word: string;
  lang: string;
  status: VocabStatus;
  /** "Catatanku": the meaning or note the user wrote. */
  user_note: string | null;
  created_at: string;
  updated_at: string;
  contexts: number;
}

/** A place a word was saved from. */
export interface NewContext {
  word: string;
  lang: string;
  book_id: number;
  cfi: string;
  sentence: string;
  chapter_title: string | null;
}

/** What saving did: a new word, a new place for a saved word, or nothing (saved there already). */
export type SaveResult = "word-added" | "context-added" | "already-saved";

const COLUMNS =
  "v.id, v.word, v.lang, v.status, v.user_note, v.created_at, v.updated_at, " +
  "(SELECT COUNT(*) FROM vocab_contexts c WHERE c.vocab_id = v.id) AS contexts";

/** The saved words of a language. */
export async function listVocab(lang: string): Promise<VocabWord[]> {
  const db = await getDb();
  return db.select<VocabWord[]>(`SELECT ${COLUMNS} FROM vocab v WHERE v.lang = $1 ORDER BY v.id`, [lang]);
}

async function getVocab(id: number): Promise<VocabWord | null> {
  const db = await getDb();
  const rows = await db.select<VocabWord[]>(`SELECT ${COLUMNS} FROM vocab v WHERE v.id = $1`, [id]);
  return rows[0] ?? null;
}

/**
 * Saves a word and the place it was found. A word saved before (same word, same language) keeps
 * its row and gets the new context; the same place saved again adds nothing.
 */
export async function saveWordContext(c: NewContext): Promise<{ word: VocabWord; result: SaveResult }> {
  const db = await getDb();
  const inserted = await db.select<Array<{ id: number }>>(
    "INSERT INTO vocab (word, lang) VALUES ($1, $2) ON CONFLICT (word, lang) DO NOTHING RETURNING id",
    [c.word, c.lang],
  );
  let id = inserted[0]?.id;
  if (id === undefined) {
    const found = await db.select<Array<{ id: number }>>("SELECT id FROM vocab WHERE word = $1 AND lang = $2", [
      c.word,
      c.lang,
    ]);
    id = found[0]?.id;
    if (id === undefined) throw new Error("Kata tidak tersimpan.");
  }
  const added = await db.select<Array<{ id: number }>>(
    `INSERT INTO vocab_contexts (vocab_id, book_id, cfi, sentence, chapter_title)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (vocab_id, book_id, cfi) DO NOTHING RETURNING id`,
    [id, c.book_id, c.cfi, c.sentence, c.chapter_title],
  );
  const word = await getVocab(id);
  if (!word) throw new Error("Kata tidak tersimpan.");
  const result: SaveResult = inserted.length ? "word-added" : added.length ? "context-added" : "already-saved";
  return { word, result };
}

/** Sets a word's learning status; null when the word no longer exists. */
export async function setVocabStatus(id: number, status: VocabStatus): Promise<VocabWord | null> {
  const db = await getDb();
  await db.execute(
    "UPDATE vocab SET status = $1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $2",
    [status, id],
  );
  return getVocab(id);
}

/** Sets "Catatanku" (null: none); null when the word no longer exists. */
export async function setVocabNote(id: number, note: string | null): Promise<VocabWord | null> {
  const db = await getDb();
  await db.execute(
    "UPDATE vocab SET user_note = $1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $2",
    [note, id],
  );
  return getVocab(id);
}

/** Deletes a word with all its contexts and cached meanings (ON DELETE CASCADE). */
export async function deleteVocab(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM vocab WHERE id = $1", [id]);
}
