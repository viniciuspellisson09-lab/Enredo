-- Mapas de relações salvos (FASE 3, etapa 3.5).
--
-- O mapa em si é calculado ao ler, a partir das fichas e relações da FASE 2;
-- aqui ficam só as escolhas do autor: o nome, os filtros (categorias, tipos
-- de relação, ficha central e distância, "até o capítulo X") e as posições
-- que ele fixou. Nada de ficha ou relação é copiado. Ficha, tipo ou capítulo
-- apagado de vez sai dos filtros e das posições; o mapa continua.

CREATE TABLE relationship_maps (
    id               TEXT PRIMARY KEY,
    name             TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    -- Ficha no centro; sem ela, o mapa geral.
    center_entity_id TEXT REFERENCES entities (id) ON DELETE SET NULL,
    -- Distância a partir da ficha central (1 ou 2).
    distance         INTEGER NOT NULL DEFAULT 2 CHECK (distance IN (1, 2)),
    -- "Como estavam até o capítulo X": um capítulo do manuscrito, ou nenhum.
    until_node_id    TEXT REFERENCES manuscript_nodes (id) ON DELETE SET NULL,
    position         INTEGER NOT NULL CHECK (position >= 0),
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL
) STRICT;

-- Categorias mostradas; nenhuma linha = todas.
CREATE TABLE relationship_map_categories (
    map_id      TEXT NOT NULL REFERENCES relationship_maps (id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
    PRIMARY KEY (map_id, category_id)
) STRICT;

-- Tipos de relação mostrados; nenhuma linha = todos.
CREATE TABLE relationship_map_types (
    map_id  TEXT NOT NULL REFERENCES relationship_maps (id) ON DELETE CASCADE,
    type_id TEXT NOT NULL REFERENCES relationship_types (id) ON DELETE CASCADE,
    PRIMARY KEY (map_id, type_id)
) STRICT;

-- Posições fixadas pelo autor, nas coordenadas do desenho.
CREATE TABLE relationship_map_pins (
    map_id    TEXT NOT NULL REFERENCES relationship_maps (id) ON DELETE CASCADE,
    entity_id TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    x         REAL NOT NULL CHECK (abs(x) <= 100000),
    y         REAL NOT NULL CHECK (abs(y) <= 100000),
    PRIMARY KEY (map_id, entity_id)
) STRICT;

CREATE INDEX relationship_map_categories_by_category ON relationship_map_categories (category_id);
CREATE INDEX relationship_map_types_by_type ON relationship_map_types (type_id);
CREATE INDEX relationship_map_pins_by_entity ON relationship_map_pins (entity_id);
CREATE INDEX relationship_maps_by_center ON relationship_maps (center_entity_id);
CREATE INDEX relationship_maps_by_until ON relationship_maps (until_node_id);

-- Contam como alteração do projeto (backup automático).
CREATE TRIGGER relationship_maps_changed_on_insert AFTER INSERT ON relationship_maps
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_maps_changed_on_update AFTER UPDATE ON relationship_maps
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_maps_changed_on_delete AFTER DELETE ON relationship_maps
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER relationship_map_categories_changed_on_insert AFTER INSERT ON relationship_map_categories
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_map_categories_changed_on_delete AFTER DELETE ON relationship_map_categories
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER relationship_map_types_changed_on_insert AFTER INSERT ON relationship_map_types
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_map_types_changed_on_delete AFTER DELETE ON relationship_map_types
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER relationship_map_pins_changed_on_insert AFTER INSERT ON relationship_map_pins
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_map_pins_changed_on_update AFTER UPDATE ON relationship_map_pins
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER relationship_map_pins_changed_on_delete AFTER DELETE ON relationship_map_pins
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
