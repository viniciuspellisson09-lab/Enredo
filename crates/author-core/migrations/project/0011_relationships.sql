-- Relações entre fichas (FASE 2, etapa 2.4).
--
-- Uma relação liga duas fichas por um tipo. O tipo diz se a relação tem
-- direção e como ela se lê de cada lado ("orienta" e "aprende com"); sem
-- direção, as duas fichas leem a mesma frase. A relação aponta para os ids
-- das fichas, nunca para nomes. Enquanto uma das fichas está na lixeira, a
-- relação fica escondida e volta com ela; apagar a ficha de vez apaga a
-- relação. A evolução é uma lista ordenada de pontos, cada um marcado por um
-- acontecimento (ficha) ou por um capítulo ou cena do manuscrito.

CREATE TABLE relationship_types (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    built_in_key  TEXT UNIQUE,
    directed      INTEGER NOT NULL CHECK (directed IN (0, 1)),
    -- Como a relação se lê a partir da primeira ficha.
    forward_label TEXT NOT NULL CHECK (length(trim(forward_label)) BETWEEN 1 AND 80),
    -- Como se lê a partir da segunda; só nos tipos com direção.
    reverse_label TEXT CHECK (reverse_label IS NULL OR length(trim(reverse_label)) BETWEEN 1 AND 80),
    position      INTEGER NOT NULL CHECK (position >= 0),
    hidden_at     TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    CHECK ((directed = 1) = (reverse_label IS NOT NULL))
) STRICT;

CREATE TABLE relationships (
    id          TEXT PRIMARY KEY,
    type_id     TEXT NOT NULL REFERENCES relationship_types (id),
    source_id   TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    target_id   TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
    history     TEXT NOT NULL DEFAULT '' CHECK (length(history) <= 20000),
    intensity   INTEGER CHECK (intensity BETWEEN 1 AND 5),
    state       TEXT NOT NULL DEFAULT '' CHECK (length(state) <= 200),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    CHECK (source_id <> target_id)
) STRICT;

CREATE INDEX relationships_by_source ON relationships (source_id);
CREATE INDEX relationships_by_target ON relationships (target_id);
CREATE INDEX relationships_by_type ON relationships (type_id);

CREATE TABLE relationship_points (
    id              TEXT PRIMARY KEY,
    relationship_id TEXT NOT NULL REFERENCES relationships (id) ON DELETE CASCADE,
    position        INTEGER NOT NULL CHECK (position >= 0),
    -- Marco do ponto: um acontecimento ou um item do manuscrito (ou nenhum).
    event_id        TEXT REFERENCES entities (id) ON DELETE SET NULL,
    node_id         TEXT REFERENCES manuscript_nodes (id) ON DELETE SET NULL,
    state           TEXT NOT NULL DEFAULT '' CHECK (length(state) <= 200),
    intensity       INTEGER CHECK (intensity BETWEEN 1 AND 5),
    note            TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    CHECK (event_id IS NULL OR node_id IS NULL)
) STRICT;

CREATE INDEX relationship_points_by_relationship ON relationship_points (relationship_id, position);
CREATE INDEX relationship_points_by_event ON relationship_points (event_id);
CREATE INDEX relationship_points_by_node ON relationship_points (node_id);

-- Tipos prontos: pessoais e do universo.
INSERT INTO relationship_types (id, name, built_in_key, directed, forward_label, reverse_label, position, created_at, updated_at) VALUES
    ('relationship-type-family', 'Familiar', 'family', 0, 'tem laço familiar com', NULL, 0, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-friendship', 'Amizade', 'friendship', 0, 'tem amizade com', NULL, 1, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-romance', 'Romance', 'romance', 0, 'tem um romance com', NULL, 2, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-rivalry', 'Rivalidade', 'rivalry', 0, 'rivaliza com', NULL, 3, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-enmity', 'Inimizade', 'enmity', 0, 'tem inimizade com', NULL, 4, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-professional', 'Profissional', 'professional', 0, 'trabalha com', NULL, 5, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-mentorship', 'Mentoria', 'mentorship', 1, 'orienta', 'aprende com', 6, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-alliance', 'Aliança', 'alliance', 0, 'tem aliança com', NULL, 7, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-belongs_to', 'Pertence a', 'belongs_to', 1, 'pertence a', 'reúne', 8, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-born_in', 'Nasceu em', 'born_in', 1, 'nasceu em', 'é o lugar de nascimento de', 9, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-owns', 'Possui', 'owns', 1, 'possui', 'está em posse de', 10, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-controls', 'Controla', 'controls', 1, 'controla', 'está sob controle de', 11, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-located_in', 'Fica em', 'located_in', 1, 'fica em', 'abriga', 12, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
    ('relationship-type-modifies', 'Modifica', 'modifies', 1, 'modifica', 'sofre mudanças de', 13, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z');

-- Toda alteração conta para o backup automático (os tipos prontos acima não).
CREATE TRIGGER relationship_types_changed_on_insert AFTER INSERT ON relationship_types
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_types_changed_on_update AFTER UPDATE ON relationship_types
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_types_changed_on_delete AFTER DELETE ON relationship_types
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationships_changed_on_insert AFTER INSERT ON relationships
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationships_changed_on_update AFTER UPDATE ON relationships
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationships_changed_on_delete AFTER DELETE ON relationships
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_points_changed_on_insert AFTER INSERT ON relationship_points
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_points_changed_on_update AFTER UPDATE ON relationship_points
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_points_changed_on_delete AFTER DELETE ON relationship_points
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
