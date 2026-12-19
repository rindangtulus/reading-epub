-- Library of imported EPUBs. The EPUB file itself is never copied or modified; only its path.
CREATE TABLE books (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    file_path        TEXT    NOT NULL UNIQUE,
    file_hash        TEXT    NOT NULL UNIQUE,      -- SHA-256 (hex) of the file; detects duplicates
    file_size        INTEGER NOT NULL,             -- bytes
    title            TEXT    NOT NULL,
    author           TEXT,
    description      TEXT,                         -- raw HTML from the EPUB; sanitize when shown
    publisher        TEXT,
    language         TEXT,
    published_date   TEXT,
    series           TEXT,
    series_index     REAL,
    cover_file       TEXT,                         -- thumbnail file name in <app data>/covers
    spine_color      TEXT    NOT NULL,             -- '#rrggbb', dominant cover color
    spine_text_color TEXT    NOT NULL,             -- '#rrggbb', readable on spine_color
    length_estimate  INTEGER NOT NULL DEFAULT 0,   -- bytes of linear spine documents
    shelf_order      INTEGER NOT NULL,
    progress         REAL    NOT NULL DEFAULT 0,   -- 0..1, written by the reader (later phase)
    last_cfi         TEXT,                         -- EPUB CFI of the reading position (later phase)
    added_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_opened_at   TEXT
);

CREATE INDEX idx_books_shelf_order ON books (shelf_order);
CREATE INDEX idx_books_last_opened ON books (last_opened_at);

-- Global app and reading settings as JSON values.
CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
