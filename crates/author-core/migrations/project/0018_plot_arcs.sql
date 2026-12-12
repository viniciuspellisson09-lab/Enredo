-- Arcos narrativos (FASE 3, etapa 3.4).
--
-- Um arco conta a trajetória de uma ficha (um personagem, um lugar...) ou de
-- uma linha de enredo, ponto a ponto. Cada ponto tem um estado ("desconfia de
-- todos"), uma tensão de 1 a 5 e uma nota, e pode ser marcado por uma cena,
-- um cartão ou um acontecimento.
--
-- A ordem dos pontos é a do livro: os marcados por uma cena (ou por um cartão
-- que aponta para uma cena) seguem a ordem do manuscrito; os outros ficam na
-- posição que o autor deu. O núcleo calcula isso ao ler, então mover uma cena
-- nunca deixa um arco fora de ordem.
--
-- Ficha, linha, cena, cartão ou acontecimento na lixeira somem do arco e
-- voltam com ele; apagar de vez tira só a ligação (o ponto fica sem marca).
-- Um arco cujo assunto foi apagado de vez continua, sem assunto, até o autor
-- escolher outro.

CREATE TABLE arcs (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
    entity_id   TEXT REFERENCES entities (id) ON DELETE SET NULL,
    thread_id   TEXT REFERENCES plot_threads (id) ON DELETE SET NULL,
    position    INTEGER NOT NULL CHECK (position >= 0),
    deleted_at  TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    -- De uma ficha ou de uma linha, nunca das duas.
    CHECK (entity_id IS NULL OR thread_id IS NULL)
) STRICT;

CREATE INDEX arcs_by_entity ON arcs (entity_id);
CREATE INDEX arcs_by_thread ON arcs (thread_id);

CREATE TABLE arc_points (
    id         TEXT PRIMARY KEY,
    arc_id     TEXT NOT NULL REFERENCES arcs (id) ON DELETE CASCADE,
    -- Ordem do autor; os pontos com cena são reordenados pela ordem do livro.
    position   INTEGER NOT NULL CHECK (position >= 0),
    state      TEXT NOT NULL CHECK (length(trim(state)) BETWEEN 1 AND 200),
    tension    INTEGER NOT NULL CHECK (tension BETWEEN 1 AND 5),
    note       TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
    node_id    TEXT REFERENCES manuscript_nodes (id) ON DELETE SET NULL,
    card_id    TEXT REFERENCES plot_cards (id) ON DELETE SET NULL,
    event_id   TEXT REFERENCES entities (id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    -- Uma marca só (ou nenhuma).
    CHECK ((node_id IS NOT NULL) + (card_id IS NOT NULL) + (event_id IS NOT NULL) <= 1)
) STRICT;

CREATE INDEX arc_points_by_arc ON arc_points (arc_id, position);
CREATE INDEX arc_points_by_node ON arc_points (node_id);
CREATE INDEX arc_points_by_card ON arc_points (card_id);
CREATE INDEX arc_points_by_event ON arc_points (event_id);

-- O histórico por campo passa a valer também para arcos e pontos. O SQLite
-- não muda um CHECK: a tabela é refeita com os mesmos registros. Os gatilhos
-- que apagam o histórico junto com o item saem antes e voltam depois.
DROP TRIGGER plot_changes_follow_thread;
DROP TRIGGER plot_changes_follow_scene;
DROP TRIGGER plot_changes_follow_card;

CREATE TABLE plot_changes_new (
    id          TEXT PRIMARY KEY,
    target_kind TEXT NOT NULL CHECK (target_kind IN ('thread', 'card', 'scene', 'arc', 'arcPoint')),
    target_id   TEXT NOT NULL,
    field       TEXT NOT NULL CHECK (length(field) BETWEEN 1 AND 40),
    old_value   TEXT CHECK (old_value IS NULL OR json_valid(old_value)),
    new_value   TEXT CHECK (new_value IS NULL OR json_valid(new_value)),
    changed_at  TEXT NOT NULL
) STRICT;

INSERT INTO plot_changes_new (id, target_kind, target_id, field, old_value, new_value, changed_at)
SELECT id, target_kind, target_id, field, old_value, new_value, changed_at FROM plot_changes;

DROP TABLE plot_changes;
ALTER TABLE plot_changes_new RENAME TO plot_changes;

CREATE INDEX plot_changes_by_target ON plot_changes (target_kind, target_id, field, changed_at);

CREATE TRIGGER plot_changes_follow_thread AFTER DELETE ON plot_threads
BEGIN DELETE FROM plot_changes WHERE target_kind = 'thread' AND target_id = OLD.id; END;
CREATE TRIGGER plot_changes_follow_scene AFTER DELETE ON manuscript_nodes
BEGIN DELETE FROM plot_changes WHERE target_kind = 'scene' AND target_id = OLD.id; END;
CREATE TRIGGER plot_changes_follow_card AFTER DELETE ON plot_cards
BEGIN DELETE FROM plot_changes WHERE target_kind = 'card' AND target_id = OLD.id; END;
CREATE TRIGGER plot_changes_follow_arc AFTER DELETE ON arcs
BEGIN DELETE FROM plot_changes WHERE target_kind = 'arc' AND target_id = OLD.id; END;
CREATE TRIGGER plot_changes_follow_arc_point AFTER DELETE ON arc_points
BEGIN DELETE FROM plot_changes WHERE target_kind = 'arcPoint' AND target_id = OLD.id; END;

-- Contam como alteração do projeto (backup automático).
CREATE TRIGGER arcs_changed_on_insert AFTER INSERT ON arcs
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER arcs_changed_on_update AFTER UPDATE ON arcs
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER arcs_changed_on_delete AFTER DELETE ON arcs
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER arc_points_changed_on_insert AFTER INSERT ON arc_points
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER arc_points_changed_on_update AFTER UPDATE ON arc_points
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER arc_points_changed_on_delete AFTER DELETE ON arc_points
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
