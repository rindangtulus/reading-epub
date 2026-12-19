-- Highlights and their notes (CLAUDE.md "Highlight & Catatan"). The book's DOM is never changed:
-- cfi_range locates the text, and the reader draws it with the foliate-js overlayer.
CREATE TABLE highlights (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id       INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    cfi_range     TEXT    NOT NULL,                 -- EPUB CFI range of the highlighted text
    text          TEXT    NOT NULL,                 -- the quoted text, whitespace collapsed
    color         TEXT    NOT NULL CHECK (color IN ('yellow', 'green', 'blue', 'pink', 'purple')),
    note          TEXT,
    chapter_title TEXT,
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    -- The same text highlighted again changes its color instead of adding a second highlight.
    UNIQUE (book_id, cfi_range)
);

CREATE INDEX idx_highlights_book ON highlights (book_id);
