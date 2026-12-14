-- Linhas de enredo e planejamento das cenas (FASE 3, etapa 3.1).
--
-- Uma linha de enredo é a trama principal, uma subtrama ou o arco de um
-- personagem. Ela tem um tom (0 a 7) para aparecer igual em todas as telas,
-- sempre ao lado do nome. Excluir manda para a lixeira; enquanto ela estiver
-- lá, some das cenas, cartões e quadros e volta com ela.
--
-- O planejamento de uma cena (situação, ponto de vista, objetivo, conflito e
-- desfecho) fica na própria cena, para o Storyboard e todos os quadros verem
-- o mesmo. Uma cena sem linha em `scene_plans` não tem nada planejado.

CREATE TABLE plot_threads (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
    kind        TEXT NOT NULL CHECK (kind IN ('main', 'subplot', 'character')),
    status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dropped')),
    tone        INTEGER NOT NULL CHECK (tone BETWEEN 0 AND 7),
    -- O personagem (ou outra ficha) de quem a linha conta o arco.
    entity_id   TEXT REFERENCES entities (id) ON DELETE SET NULL,
    position    INTEGER NOT NULL CHECK (position >= 0),
    deleted_at  TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
) STRICT;

CREATE INDEX plot_threads_by_entity ON plot_threads (entity_id);

CREATE TABLE scene_plans (
    node_id       TEXT PRIMARY KEY REFERENCES manuscript_nodes (id) ON DELETE CASCADE,
    -- Nula enquanto o autor não diz em que pé a cena está.
    status        TEXT CHECK (status IS NULL OR status IN ('idea', 'draft', 'revision', 'done')),
    pov_entity_id TEXT REFERENCES entities (id) ON DELETE SET NULL,
    goal          TEXT NOT NULL DEFAULT '' CHECK (length(goal) <= 2000),
    conflict      TEXT NOT NULL DEFAULT '' CHECK (length(conflict) <= 2000),
    outcome       TEXT NOT NULL DEFAULT '' CHECK (length(outcome) <= 2000),
    updated_at    TEXT NOT NULL
) STRICT;

CREATE INDEX scene_plans_by_pov ON scene_plans (pov_entity_id);

-- Por quais linhas cada cena passa, na ordem em que o autor as marcou.
CREATE TABLE scene_threads (
    node_id    TEXT NOT NULL REFERENCES manuscript_nodes (id) ON DELETE CASCADE,
    thread_id  TEXT NOT NULL REFERENCES plot_threads (id) ON DELETE CASCADE,
    position   INTEGER NOT NULL CHECK (position >= 0),
    created_at TEXT NOT NULL,
    PRIMARY KEY (node_id, thread_id)
) STRICT;

CREATE INDEX scene_threads_by_thread ON scene_threads (thread_id);

-- Histórico por campo das linhas, dos cartões e do planejamento das cenas,
-- com as mesmas regras das fichas: edições seguidas do mesmo campo em menos
-- de 10 minutos viram um registro, e ficam os registros dos últimos 12 meses
-- ou os 50 mais recentes de cada campo. Valores em JSON; nulo = vazio.
CREATE TABLE plot_changes (
    id          TEXT PRIMARY KEY,
    target_kind TEXT NOT NULL CHECK (target_kind IN ('thread', 'card', 'scene')),
    target_id   TEXT NOT NULL,
    field       TEXT NOT NULL CHECK (length(field) BETWEEN 1 AND 40),
    old_value   TEXT CHECK (old_value IS NULL OR json_valid(old_value)),
    new_value   TEXT CHECK (new_value IS NULL OR json_valid(new_value)),
    changed_at  TEXT NOT NULL
) STRICT;

CREATE INDEX plot_changes_by_target ON plot_changes (target_kind, target_id, field, changed_at);

-- O histórico some junto com o que ele conta.
CREATE TRIGGER plot_changes_follow_thread AFTER DELETE ON plot_threads
BEGIN DELETE FROM plot_changes WHERE target_kind = 'thread' AND target_id = OLD.id; END;
CREATE TRIGGER plot_changes_follow_scene AFTER DELETE ON manuscript_nodes
BEGIN DELETE FROM plot_changes WHERE target_kind = 'scene' AND target_id = OLD.id; END;

-- Contam como alteração do projeto (backup automático).
CREATE TRIGGER plot_threads_changed_on_insert AFTER INSERT ON plot_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER plot_threads_changed_on_update AFTER UPDATE ON plot_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER plot_threads_changed_on_delete AFTER DELETE ON plot_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER scene_plans_changed_on_insert AFTER INSERT ON scene_plans
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER scene_plans_changed_on_update AFTER UPDATE ON scene_plans
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER scene_plans_changed_on_delete AFTER DELETE ON scene_plans
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER scene_threads_changed_on_insert AFTER INSERT ON scene_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER scene_threads_changed_on_update AFTER UPDATE ON scene_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER scene_threads_changed_on_delete AFTER DELETE ON scene_threads
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
