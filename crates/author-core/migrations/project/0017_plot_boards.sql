-- Quadros de enredo e cartões (FASE 3, etapa 3.1).
--
-- Um quadro tem colunas com nomes do autor (atos, episódios, partes) e, se
-- ele quiser, faixas: cada faixa é uma linha de enredo. Um cartão fica numa
-- coluna e numa faixa (ou em "sem linha", `lane_id` nulo), na ordem de
-- `position` dentro dessa casa. Nenhuma estrutura é imposta: um quadro pode
-- ter uma coluna só e nenhuma faixa.
--
-- Um cartão pertence a um quadro e pode apontar para uma cena. O
-- planejamento da cena continua na cena (`scene_plans`); a situação do
-- cartão vale só enquanto ele não aponta para uma cena.

CREATE TABLE boards (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
    position    INTEGER NOT NULL CHECK (position >= 0),
    deleted_at  TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
) STRICT;

CREATE TABLE board_columns (
    id         TEXT PRIMARY KEY,
    board_id   TEXT NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    position   INTEGER NOT NULL CHECK (position >= 0),
    created_at TEXT NOT NULL
) STRICT;

CREATE INDEX board_columns_by_board ON board_columns (board_id, position);

-- Uma faixa por linha de enredo; apagar a linha de vez apaga a faixa, e os
-- cartões dela vão para "sem linha".
CREATE TABLE board_lanes (
    id         TEXT PRIMARY KEY,
    board_id   TEXT NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    thread_id  TEXT NOT NULL REFERENCES plot_threads (id) ON DELETE CASCADE,
    position   INTEGER NOT NULL CHECK (position >= 0),
    created_at TEXT NOT NULL,
    UNIQUE (board_id, thread_id)
) STRICT;

CREATE INDEX board_lanes_by_thread ON board_lanes (thread_id);

CREATE TABLE plot_cards (
    id         TEXT PRIMARY KEY,
    board_id   TEXT NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
    -- O núcleo leva os cartões de uma coluna para outra antes de apagá-la;
    -- a cascata só age quando o quadro inteiro é apagado.
    column_id  TEXT NOT NULL REFERENCES board_columns (id) ON DELETE CASCADE,
    lane_id    TEXT REFERENCES board_lanes (id) ON DELETE SET NULL,
    position   INTEGER NOT NULL CHECK (position >= 0),
    title      TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    summary    TEXT NOT NULL DEFAULT '' CHECK (length(summary) <= 4000),
    kind       TEXT NOT NULL CHECK (kind IN ('scene', 'conflict', 'twist', 'goal', 'reveal', 'other')),
    status     TEXT CHECK (status IS NULL OR status IN ('idea', 'draft', 'revision', 'done')),
    node_id    TEXT REFERENCES manuscript_nodes (id) ON DELETE SET NULL,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX plot_cards_by_board ON plot_cards (board_id, column_id, lane_id, position);
CREATE INDEX plot_cards_by_node ON plot_cards (node_id);

-- Fichas citadas pelo cartão (personagens, lugares, acontecimentos...).
CREATE TABLE card_entities (
    card_id    TEXT NOT NULL REFERENCES plot_cards (id) ON DELETE CASCADE,
    entity_id  TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    position   INTEGER NOT NULL CHECK (position >= 0),
    created_at TEXT NOT NULL,
    PRIMARY KEY (card_id, entity_id)
) STRICT;

CREATE INDEX card_entities_by_entity ON card_entities (entity_id);

-- Linhas de enredo do cartão (além da faixa onde ele está).
CREATE TABLE card_threads (
    card_id    TEXT NOT NULL REFERENCES plot_cards (id) ON DELETE CASCADE,
    thread_id  TEXT NOT NULL REFERENCES plot_threads (id) ON DELETE CASCADE,
    position   INTEGER NOT NULL CHECK (position >= 0),
    created_at TEXT NOT NULL,
    PRIMARY KEY (card_id, thread_id)
) STRICT;

CREATE INDEX card_threads_by_thread ON card_threads (thread_id);

CREATE TRIGGER plot_changes_follow_card AFTER DELETE ON plot_cards
BEGIN DELETE FROM plot_changes WHERE target_kind = 'card' AND target_id = OLD.id; END;

-- Contam como alteração do projeto (backup automático).
CREATE TRIGGER boards_changed_on_insert AFTER INSERT ON boards
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER boards_changed_on_update AFTER UPDATE ON boards
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER boards_changed_on_delete AFTER DELETE ON boards
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER board_columns_changed_on_insert AFTER INSERT ON board_columns
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER board_columns_changed_on_update AFTER UPDATE ON board_columns
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER board_columns_changed_on_delete AFTER DELETE ON board_columns
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER board_lanes_changed_on_insert AFTER INSERT ON board_lanes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER board_lanes_changed_on_update AFTER UPDATE ON board_lanes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER board_lanes_changed_on_delete AFTER DELETE ON board_lanes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER plot_cards_changed_on_insert AFTER INSERT ON plot_cards
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER plot_cards_changed_on_update AFTER UPDATE ON plot_cards
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER plot_cards_changed_on_delete AFTER DELETE ON plot_cards
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER card_entities_changed_on_insert AFTER INSERT ON card_entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER card_entities_changed_on_update AFTER UPDATE ON card_entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER card_entities_changed_on_delete AFTER DELETE ON card_entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER card_threads_changed_on_insert AFTER INSERT ON card_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER card_threads_changed_on_update AFTER UPDATE ON card_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER card_threads_changed_on_delete AFTER DELETE ON card_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
