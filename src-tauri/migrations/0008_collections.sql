-- Collections of books (CLAUDE.md "Library" > Koleksi). A book can be in many collections;
-- deleting a collection or a book only removes the membership, never the other side.
CREATE TABLE collections (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    -- Unique whatever the (ASCII) letter case; the app trims and checks it too.
    name       TEXT    NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) BETWEEN 1 AND 60),
    sort_order INTEGER NOT NULL,                  -- order in the filter and "Kelola koleksi"
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE book_collections (
    book_id       INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    collection_id INTEGER NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
    -- The collection's own shelf order ("Urutan rak" while filtered on it); new members go last.
    position      INTEGER NOT NULL,
    added_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (collection_id, book_id)
);

CREATE INDEX idx_book_collections_book ON book_collections (book_id);
