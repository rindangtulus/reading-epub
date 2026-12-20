-- Bookmarks (CLAUDE.md, Fase 4c): marked pages of a book, at the start of the page (EPUB CFI).
CREATE TABLE bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    cfi TEXT NOT NULL,
    -- Made when marking: the chapter's title and the first words of the page.
    label TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (book_id, cfi)
);

CREATE INDEX idx_bookmarks_book ON bookmarks (book_id);
