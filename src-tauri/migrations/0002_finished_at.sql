-- When the book was last read to its end (progress 100% or its last page); NULL if never.
-- Kept when the reader later moves back or starts over, so "finished" isn't lost on a re-read.
ALTER TABLE books ADD COLUMN finished_at TEXT;
