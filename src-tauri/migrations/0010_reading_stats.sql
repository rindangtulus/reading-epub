-- Statistics (CLAUDE.md "Statistik membaca").

-- How much of the book a session read: bytes of the book's linear XHTML (the unit of
-- books.length_estimate and foliate-js sizes) passed by turning pages or scrolling forward.
-- Jumps (contents, progress bar, search) don't count. Reading speed = read_chars / active_seconds
-- over sessions with read_chars > 0 (sessions saved before this column have 0).
ALTER TABLE reading_sessions ADD COLUMN read_chars INTEGER NOT NULL DEFAULT 0;

-- Every time a book was read to its end; books.finished_at stays the last time (labels).
CREATE TABLE book_finishes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id     INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    finished_at TEXT    NOT NULL                -- ISO 8601 UTC
);

CREATE INDEX idx_book_finishes_book ON book_finishes (book_id);
CREATE INDEX idx_book_finishes_at ON book_finishes (finished_at);

INSERT INTO book_finishes (book_id, finished_at)
SELECT id, finished_at FROM books WHERE finished_at IS NOT NULL;

-- A re-read of a finished book in progress: the bytes read (page turns) since it began; NULL
-- when none. It begins when a finished book's position goes back under half the book, and a new
-- finish is recorded only when the end is reached after reading a good part of the book again.
ALTER TABLE books ADD COLUMN reread_chars INTEGER;
