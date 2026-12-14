-- Cronologia e calendários (FASE 2, etapa 2.5).
--
-- Datas são guardadas pelas partes, em JSON (`calendarId`, `era`, `year`,
-- `month`, `day`, `hour`, `minute`), como em um campo de data de ficha. A
-- posição de cada data no tempo é calculada pelo núcleo a partir das partes e
-- do calendário, sempre que preciso; nada aqui guarda essa posição, então
-- mudar um calendário nunca deixa uma ordem velha para trás.

CREATE TABLE calendars (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    built_in_key  TEXT UNIQUE,
    is_default    INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    -- Nomes dos dias da semana (lista JSON); vazia sem semana.
    week_days     TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(week_days) AND json_type(week_days) = 'array'),
    week_offset   INTEGER NOT NULL DEFAULT 0 CHECK (week_offset >= 0),
    hours_per_day INTEGER NOT NULL CHECK (hours_per_day BETWEEN 1 AND 1000),
    leap_rule     TEXT NOT NULL CHECK (leap_rule IN ('none', 'gregorian', 'every')),
    leap_years    INTEGER CHECK (leap_years IS NULL OR leap_years >= 1),
    leap_month    INTEGER CHECK (leap_month IS NULL OR leap_month >= 0),
    leap_days     INTEGER CHECK (leap_days IS NULL OR leap_days >= 1),
    -- Dia da linha comum do projeto em que começa o ano base do calendário.
    epoch_day     INTEGER NOT NULL DEFAULT 0,
    position      INTEGER NOT NULL CHECK (position >= 0),
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    CHECK ((leap_rule = 'every') = (leap_years IS NOT NULL AND leap_month IS NOT NULL AND leap_days IS NOT NULL))
) STRICT;

-- Um calendário padrão só.
CREATE UNIQUE INDEX calendars_one_default ON calendars (is_default) WHERE is_default = 1;

CREATE TABLE calendar_months (
    calendar_id TEXT NOT NULL REFERENCES calendars (id) ON DELETE CASCADE,
    position    INTEGER NOT NULL CHECK (position >= 0),
    name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    days        INTEGER NOT NULL CHECK (days BETWEEN 1 AND 1000),
    PRIMARY KEY (calendar_id, position)
) STRICT;

CREATE TABLE calendar_eras (
    id           TEXT PRIMARY KEY,
    calendar_id  TEXT NOT NULL REFERENCES calendars (id) ON DELETE CASCADE,
    position     INTEGER NOT NULL CHECK (position >= 0),
    name         TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    abbreviation TEXT NOT NULL DEFAULT '' CHECK (length(abbreviation) <= 20),
    -- Conta os anos para trás (só a primeira era).
    backward     INTEGER NOT NULL DEFAULT 0 CHECK (backward IN (0, 1)),
    -- Duração em anos; nula na última era e na que conta para trás.
    length_years INTEGER CHECK (length_years IS NULL OR length_years >= 1)
) STRICT;

CREATE INDEX calendar_eras_by_calendar ON calendar_eras (calendar_id, position);

-- Datas de um acontecimento (ficha da categoria Acontecimento). Sem início,
-- o acontecimento fica na lista "sem data", na ordem de `sequence`.
CREATE TABLE event_dates (
    entity_id   TEXT PRIMARY KEY REFERENCES entities (id) ON DELETE CASCADE,
    start_value TEXT CHECK (start_value IS NULL OR json_valid(start_value)),
    end_value   TEXT CHECK (end_value IS NULL OR json_valid(end_value)),
    -- Ordem à mão entre acontecimentos sem data e entre os que empatam.
    sequence    INTEGER NOT NULL DEFAULT 0,
    updated_at  TEXT NOT NULL,
    CHECK (end_value IS NULL OR start_value IS NOT NULL)
) STRICT;

-- Fichas que participam de um acontecimento (personagens, lugares...).
CREATE TABLE event_participants (
    event_id   TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    entity_id  TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    role       TEXT NOT NULL DEFAULT '' CHECK (length(role) <= 200),
    position   INTEGER NOT NULL CHECK (position >= 0),
    created_at TEXT NOT NULL,
    PRIMARY KEY (event_id, entity_id),
    CHECK (event_id <> entity_id)
) STRICT;

CREATE INDEX event_participants_by_entity ON event_participants (entity_id);

-- Fichas ligadas a capítulos e cenas. Nesta etapa, os acontecimentos; na
-- 2.7, toda ficha que aparece numa cena.
CREATE TABLE node_entities (
    node_id    TEXT NOT NULL REFERENCES manuscript_nodes (id) ON DELETE CASCADE,
    entity_id  TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (node_id, entity_id)
) STRICT;

CREATE INDEX node_entities_by_entity ON node_entities (entity_id);

-- Períodos com nome (uma guerra, uma era), mostrados como faixas.
CREATE TABLE periods (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
    start_value TEXT NOT NULL CHECK (json_valid(start_value)),
    end_value   TEXT CHECK (end_value IS NULL OR json_valid(end_value)),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
) STRICT;

-- O calendário gregoriano, padrão de todo projeto. As datas gravadas antes
-- desta etapa não dizem o calendário, então ficam neste.
INSERT INTO calendars (id, name, built_in_key, is_default, week_days, week_offset, hours_per_day, leap_rule, epoch_day, position, created_at, updated_at) VALUES
    ('calendar-gregorian', 'Gregoriano', 'gregorian', 1, '["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"]', 1, 24, 'gregorian', 0, 0, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z');
INSERT INTO calendar_months (calendar_id, position, name, days) VALUES
    ('calendar-gregorian', 0, 'Janeiro', 31),
    ('calendar-gregorian', 1, 'Fevereiro', 28),
    ('calendar-gregorian', 2, 'Março', 31),
    ('calendar-gregorian', 3, 'Abril', 30),
    ('calendar-gregorian', 4, 'Maio', 31),
    ('calendar-gregorian', 5, 'Junho', 30),
    ('calendar-gregorian', 6, 'Julho', 31),
    ('calendar-gregorian', 7, 'Agosto', 31),
    ('calendar-gregorian', 8, 'Setembro', 30),
    ('calendar-gregorian', 9, 'Outubro', 31),
    ('calendar-gregorian', 10, 'Novembro', 30),
    ('calendar-gregorian', 11, 'Dezembro', 31);
INSERT INTO calendar_eras (id, calendar_id, position, name, abbreviation, backward, length_years) VALUES
    ('era-gregorian-bc', 'calendar-gregorian', 0, 'antes de Cristo', 'a.C.', 1, NULL),
    ('era-gregorian-ad', 'calendar-gregorian', 1, 'depois de Cristo', 'd.C.', 0, NULL);

-- Datas gravadas antes desta etapa passam a dizer o calendário delas (o
-- gregoriano). Daqui em diante toda data guarda o calendário, e trocar o
-- calendário padrão não muda o sentido de nenhuma data já escrita. Isso não
-- é trabalho novo do autor: o contador de alterações volta ao que era.
CREATE TEMP TABLE saved_change_counter AS SELECT counter FROM project_changes WHERE id = 1;
UPDATE entity_values
SET value = json_set(value, '$.calendarId', 'calendar-gregorian')
WHERE json_type(value) = 'object'
  AND json_type(value, '$.calendarId') IS NULL
  AND json_type(value, '$.year') = 'integer'
  AND field_id IN (SELECT id FROM template_fields WHERE field_type = 'date');
UPDATE entity_changes
SET old_value = CASE
        WHEN old_value IS NOT NULL AND json_type(old_value) = 'object' AND json_type(old_value, '$.calendarId') IS NULL AND json_type(old_value, '$.year') = 'integer'
        THEN json_set(old_value, '$.calendarId', 'calendar-gregorian') ELSE old_value END,
    new_value = CASE
        WHEN new_value IS NOT NULL AND json_type(new_value) = 'object' AND json_type(new_value, '$.calendarId') IS NULL AND json_type(new_value, '$.year') = 'integer'
        THEN json_set(new_value, '$.calendarId', 'calendar-gregorian') ELSE new_value END
WHERE field_id IN (SELECT id FROM template_fields WHERE field_type = 'date');
UPDATE project_changes SET counter = (SELECT counter FROM saved_change_counter) WHERE id = 1;
DROP TABLE saved_change_counter;

CREATE TRIGGER calendars_changed_on_insert AFTER INSERT ON calendars
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendars_changed_on_update AFTER UPDATE ON calendars
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendars_changed_on_delete AFTER DELETE ON calendars
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendar_months_changed_on_insert AFTER INSERT ON calendar_months
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendar_months_changed_on_update AFTER UPDATE ON calendar_months
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendar_months_changed_on_delete AFTER DELETE ON calendar_months
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendar_eras_changed_on_insert AFTER INSERT ON calendar_eras
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendar_eras_changed_on_update AFTER UPDATE ON calendar_eras
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER calendar_eras_changed_on_delete AFTER DELETE ON calendar_eras
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER event_dates_changed_on_insert AFTER INSERT ON event_dates
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER event_dates_changed_on_update AFTER UPDATE ON event_dates
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER event_dates_changed_on_delete AFTER DELETE ON event_dates
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER event_participants_changed_on_insert AFTER INSERT ON event_participants
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER event_participants_changed_on_update AFTER UPDATE ON event_participants
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER event_participants_changed_on_delete AFTER DELETE ON event_participants
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER node_entities_changed_on_insert AFTER INSERT ON node_entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER node_entities_changed_on_update AFTER UPDATE ON node_entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER node_entities_changed_on_delete AFTER DELETE ON node_entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER periods_changed_on_insert AFTER INSERT ON periods
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER periods_changed_on_update AFTER UPDATE ON periods
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER periods_changed_on_delete AFTER DELETE ON periods
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
