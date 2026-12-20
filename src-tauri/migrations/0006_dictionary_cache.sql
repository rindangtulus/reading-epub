-- Results of the online dictionaries (CLAUDE.md "Vocab" > Data), for every word ever looked up,
-- saved in Vocab or not: they can be read offline later. Saved words find theirs by word + lang.
CREATE TABLE dictionary_cache (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    word         TEXT    NOT NULL,              -- normalized, as vocab.word
    lang         TEXT    NOT NULL,              -- the word's language (the book's, primary subtag)
    target_lang  TEXT    NOT NULL,              -- the language of the meaning ("id", "en")
    source       TEXT    NOT NULL CHECK (source IN ('dictionaryapi', 'mymemory')),
    status       TEXT    NOT NULL CHECK (status IN ('found', 'not_found')),  -- not_found is retried after 7 days
    payload_json TEXT,                          -- the result in the app's own shape; null when not_found
    fetched_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (word, lang, target_lang, source)
);

-- Replaced by dictionary_cache before it was ever written to.
DROP TABLE vocab_definitions;
