-- Vocab (CLAUDE.md "Vocab"): words saved while reading, the places they were found, and (from
-- Fase 5c) the cached results of the online dictionaries.

-- One row per word per language: the same word saved again only adds a context.
CREATE TABLE vocab (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    word       TEXT    NOT NULL,                 -- normalized: lower case, no punctuation at the ends
    lang       TEXT    NOT NULL,                 -- the book's language, primary subtag ("en", "id")
    status     TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'learning', 'known')),
    user_note  TEXT,                             -- "Catatanku": the meaning/note the user writes
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (word, lang)
);

-- Where a word was saved: the sentence around it, in which book and chapter, at which CFI.
CREATE TABLE vocab_contexts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    vocab_id      INTEGER NOT NULL REFERENCES vocab (id) ON DELETE CASCADE,
    book_id       INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    cfi           TEXT    NOT NULL,              -- EPUB CFI range of the saved text
    sentence      TEXT    NOT NULL,
    chapter_title TEXT,
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    -- Saving the word at the same place again adds nothing.
    UNIQUE (vocab_id, book_id, cfi)
);

CREATE INDEX idx_vocab_contexts_book ON vocab_contexts (book_id);

-- Results of the online dictionaries (Fase 5c), kept so they can be read offline. Only what the
-- dictionaries return; what the user writes is vocab.user_note.
CREATE TABLE vocab_definitions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    vocab_id     INTEGER NOT NULL REFERENCES vocab (id) ON DELETE CASCADE,
    source       TEXT    NOT NULL CHECK (source IN ('dictionaryapi', 'mymemory')),
    payload_json TEXT    NOT NULL,
    fetched_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (vocab_id, source)
);
