-- Shelf order (CLAUDE.md "Library" > "Shelf"): books can now be arranged on the shelves by
-- dragging. The starting order is the date each book was added (then its id), numbered 1..n
-- with no gaps; new imports go after the last one.
UPDATE books
SET shelf_order = (
    SELECT n FROM (
        SELECT id AS book_id, ROW_NUMBER() OVER (ORDER BY added_at, id) AS n FROM books
    ) WHERE book_id = books.id
);
