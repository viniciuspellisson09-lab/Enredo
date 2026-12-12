-- Verificação temporal e régua proporcional (FASE 3, etapa 3.6).
--
-- A verificação é calculada a cada pedido; aqui fica só o que o autor decidiu:
-- os conflitos e avisos marcados como intencionais, com o motivo. A chave diz
-- a regra e os itens envolvidos; se a situação some, a marca fica sem efeito.
--
-- As vistas salvas da régua guardam o tipo de faixa (personagens, lugares ou
-- linhas de enredo) e quais faixas, na ordem; nunca copiam acontecimentos.

CREATE TABLE timeline_checks_ignored (
    check_key  TEXT PRIMARY KEY CHECK (length(check_key) BETWEEN 1 AND 1000),
    kind       TEXT NOT NULL CHECK (kind IN (
        'endBeforeStart', 'twoPlacesAtOnce', 'beforeBirth', 'afterDeath',
        'outsideCalendar', 'sceneOutOfOrder', 'relationshipOutOfOrder')),
    reason     TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
    created_at TEXT NOT NULL
) STRICT;

CREATE TABLE timeline_views (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    lane_kind  TEXT NOT NULL CHECK (lane_kind IN ('character', 'place', 'thread')),
    position   INTEGER NOT NULL CHECK (position >= 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;

-- Uma faixa é uma ficha (personagem ou lugar) ou uma linha de enredo.
CREATE TABLE timeline_view_lanes (
    view_id   TEXT NOT NULL REFERENCES timeline_views (id) ON DELETE CASCADE,
    position  INTEGER NOT NULL CHECK (position >= 0),
    entity_id TEXT REFERENCES entities (id) ON DELETE CASCADE,
    thread_id TEXT REFERENCES plot_threads (id) ON DELETE CASCADE,
    PRIMARY KEY (view_id, position),
    CHECK ((entity_id IS NULL) <> (thread_id IS NULL))
) STRICT;

CREATE UNIQUE INDEX timeline_view_lanes_entity ON timeline_view_lanes (view_id, entity_id) WHERE entity_id IS NOT NULL;
CREATE UNIQUE INDEX timeline_view_lanes_thread ON timeline_view_lanes (view_id, thread_id) WHERE thread_id IS NOT NULL;
CREATE INDEX timeline_view_lanes_by_entity ON timeline_view_lanes (entity_id);
CREATE INDEX timeline_view_lanes_by_thread ON timeline_view_lanes (thread_id);

-- Contam como alteração do projeto (backup automático).
CREATE TRIGGER timeline_checks_ignored_changed_on_insert AFTER INSERT ON timeline_checks_ignored
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER timeline_checks_ignored_changed_on_update AFTER UPDATE ON timeline_checks_ignored
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER timeline_checks_ignored_changed_on_delete AFTER DELETE ON timeline_checks_ignored
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER timeline_views_changed_on_insert AFTER INSERT ON timeline_views
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER timeline_views_changed_on_update AFTER UPDATE ON timeline_views
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER timeline_views_changed_on_delete AFTER DELETE ON timeline_views
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER timeline_view_lanes_changed_on_insert AFTER INSERT ON timeline_view_lanes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER timeline_view_lanes_changed_on_delete AFTER DELETE ON timeline_view_lanes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
