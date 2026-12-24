-- Reading sessions, for statistics later (no view yet). Only active time counts: a session's
-- clock pauses after 2 minutes without interaction, while the window is not focused, and while
-- the app is minimized. A pause longer than 30 minutes starts a new session.
CREATE TABLE reading_sessions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id        INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    started_at     TEXT    NOT NULL,              -- ISO 8601 UTC, first active moment
    ended_at       TEXT    NOT NULL,              -- ISO 8601 UTC, last active moment
    active_seconds INTEGER NOT NULL CHECK (active_seconds >= 0)
);

CREATE INDEX idx_reading_sessions_book ON reading_sessions (book_id);
CREATE INDEX idx_reading_sessions_started ON reading_sessions (started_at);
