-- Busca do enredo (3.7). Ampliamos os dois CHECKs sem tocar no FTS5.
-- Os ids de search_docs são os rowids do índice. A fila pode conter
-- alterações ainda não processadas, inclusive exclusões.
CREATE TABLE search_docs_new (
    id        INTEGER PRIMARY KEY,
    kind      TEXT NOT NULL CHECK (kind IN ('node', 'entity', 'relationship', 'note', 'thread', 'card')),
    target_id TEXT NOT NULL,
    UNIQUE (kind, target_id)
) STRICT;
INSERT INTO search_docs_new SELECT id, kind, target_id FROM search_docs;
DROP TABLE search_docs;
ALTER TABLE search_docs_new RENAME TO search_docs;

-- Os gatilhos da 0015 apontam para search_dirty. Recriá-la com o nome
-- original antes de qualquer ALTER TABLE mantém esses gatilhos válidos.
CREATE TEMP TABLE pending_search AS SELECT kind, target_id FROM search_dirty;
DROP TABLE search_dirty;
CREATE TABLE search_dirty (
    kind      TEXT NOT NULL CHECK (kind IN ('node', 'entity', 'relationship', 'note', 'thread', 'card')),
    target_id TEXT NOT NULL,
    PRIMARY KEY (kind, target_id)
) STRICT, WITHOUT ROWID;
INSERT INTO search_dirty SELECT kind, target_id FROM pending_search;
DROP TABLE pending_search;

INSERT INTO search_dirty SELECT 'thread', id FROM plot_threads;
INSERT INTO search_dirty SELECT 'card', id FROM plot_cards;

CREATE TRIGGER search_mark_thread_insert AFTER INSERT ON plot_threads
BEGIN
    INSERT INTO search_dirty SELECT 'thread', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'thread' AND target_id = NEW.id);
END;

CREATE TRIGGER search_mark_thread_update AFTER UPDATE OF name, description, deleted_at ON plot_threads
BEGIN
    INSERT INTO search_dirty SELECT 'thread', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'thread' AND target_id = NEW.id);
END;

CREATE TRIGGER search_mark_thread_delete AFTER DELETE ON plot_threads
BEGIN
    INSERT INTO search_dirty SELECT 'thread', OLD.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'thread' AND target_id = OLD.id);
END;

CREATE TRIGGER search_mark_card_insert AFTER INSERT ON plot_cards
BEGIN
    INSERT INTO search_dirty SELECT 'card', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'card' AND target_id = NEW.id);
END;

CREATE TRIGGER search_mark_card_update AFTER UPDATE OF title, summary, deleted_at ON plot_cards
BEGIN
    INSERT INTO search_dirty SELECT 'card', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'card' AND target_id = NEW.id);
END;

CREATE TRIGGER search_mark_card_delete AFTER DELETE ON plot_cards
BEGIN
    INSERT INTO search_dirty SELECT 'card', OLD.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'card' AND target_id = OLD.id);
END;

-- Um quadro inteiro na lixeira não deve ocupar as vagas de outros resultados.
CREATE TRIGGER search_mark_board_cards AFTER UPDATE OF deleted_at ON boards
BEGIN
    INSERT INTO search_dirty SELECT 'card', c.id FROM plot_cards c
    WHERE c.board_id = NEW.id AND NOT EXISTS
        (SELECT 1 FROM search_dirty WHERE kind = 'card' AND target_id = c.id);
END;
