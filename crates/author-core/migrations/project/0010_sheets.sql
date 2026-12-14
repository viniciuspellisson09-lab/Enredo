-- Fichas de personagens e do universo (FASE 2, etapa 2.1).
--
-- Um motor só para tudo (decisão D8): cada ficha pertence a uma categoria e
-- segue um modelo, feito de seções e campos tipados. Os valores ficam em
-- JSON, conferido pelo núcleo conforme o tipo do campo. Um campo ou seção
-- removido do modelo continua aqui (`removed_at`), para que nenhum valor se
-- perca. As categorias e modelos prontos são inseridos no fim, com ids fixos.

CREATE TABLE templates (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    -- Categoria pronta de onde o modelo veio; nulo nos modelos do autor.
    built_in_key TEXT UNIQUE,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
) STRICT;

CREATE TABLE template_sections (
    id          TEXT PRIMARY KEY,
    template_id TEXT NOT NULL REFERENCES templates (id) ON DELETE CASCADE,
    -- Chave estável das seções prontas; nula nas do autor.
    key         TEXT,
    title       TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    position    INTEGER NOT NULL CHECK (position >= 0),
    -- Oculta em todas as fichas do modelo (o autor pode mostrar de novo).
    hidden      INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
    removed_at  TEXT
) STRICT;

CREATE INDEX template_sections_by_template ON template_sections (template_id, position);

CREATE TABLE template_fields (
    id          TEXT PRIMARY KEY,
    section_id  TEXT NOT NULL REFERENCES template_sections (id) ON DELETE CASCADE,
    key         TEXT,
    label       TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 120),
    field_type  TEXT NOT NULL CHECK (field_type IN (
                    'short_text', 'long_text', 'number', 'boolean', 'date', 'choice',
                    'multi_choice', 'text_list', 'entity_ref', 'image')),
    options     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(options)),
    position    INTEGER NOT NULL CHECK (position >= 0),
    removed_at  TEXT
) STRICT;

CREATE INDEX template_fields_by_section ON template_fields (section_id, position);

CREATE TABLE categories (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    built_in_key TEXT UNIQUE,
    -- Onde a categoria aparece: Personagens ou Mundo.
    group_key    TEXT NOT NULL CHECK (group_key IN ('characters', 'world')),
    -- Modelo das fichas novas da categoria.
    template_id  TEXT NOT NULL REFERENCES templates (id),
    position     INTEGER NOT NULL CHECK (position >= 0),
    hidden_at    TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
) STRICT;

CREATE TABLE entities (
    id             TEXT PRIMARY KEY,
    category_id    TEXT NOT NULL REFERENCES categories (id),
    template_id    TEXT NOT NULL REFERENCES templates (id),
    name           TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
    summary        TEXT NOT NULL DEFAULT '' CHECK (length(summary) <= 2000),
    image_asset_id TEXT REFERENCES assets (id),
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL,
    -- Na lixeira do projeto quando preenchido.
    deleted_at     TEXT
) STRICT;

CREATE INDEX entities_by_category ON entities (category_id, name);

CREATE TABLE entity_aliases (
    entity_id TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    position  INTEGER NOT NULL CHECK (position >= 0),
    alias     TEXT NOT NULL CHECK (length(trim(alias)) BETWEEN 1 AND 200),
    PRIMARY KEY (entity_id, position)
) STRICT, WITHOUT ROWID;

CREATE TABLE entity_values (
    entity_id  TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    field_id   TEXT NOT NULL REFERENCES template_fields (id),
    value      TEXT NOT NULL CHECK (json_valid(value)),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (entity_id, field_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX entity_values_by_field ON entity_values (field_id);

-- Seções que o autor ocultou numa ficha só.
CREATE TABLE entity_hidden_sections (
    entity_id  TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    section_id TEXT NOT NULL REFERENCES template_sections (id) ON DELETE CASCADE,
    PRIMARY KEY (entity_id, section_id)
) STRICT, WITHOUT ROWID;

-- Histórico de alterações. `old_value` e `new_value` em JSON; nulo = vazio.
-- Edições seguidas do mesmo alvo em menos de 10 minutos viram um registro.
CREATE TABLE entity_changes (
    id         TEXT PRIMARY KEY,
    entity_id  TEXT NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    target     TEXT NOT NULL CHECK (target IN ('name', 'summary', 'aliases', 'field')),
    field_id   TEXT REFERENCES template_fields (id),
    old_value  TEXT CHECK (old_value IS NULL OR json_valid(old_value)),
    new_value  TEXT CHECK (new_value IS NULL OR json_valid(new_value)),
    changed_at TEXT NOT NULL,
    CHECK ((target = 'field') = (field_id IS NOT NULL))
) STRICT;

CREATE INDEX entity_changes_by_entity ON entity_changes (entity_id, changed_at);

-- Categorias e modelos prontos.
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-character', 'Personagem', 'character', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-character-identity', 'template-character', 'identity', 'Identidade', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-full_name', 'section-character-identity', 'full_name', 'Nome completo', 'short_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-birth_name', 'section-character-identity', 'birth_name', 'Nome de nascimento', 'short_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-age', 'section-character-identity', 'age', 'Idade', 'short_text', '{}', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-birth_date', 'section-character-identity', 'birth_date', 'Data de nascimento', 'date', '{}', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-death_date', 'section-character-identity', 'death_date', 'Data de morte', 'date', '{}', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-birthplace', 'section-character-identity', 'birthplace', 'Local de nascimento', 'entity_ref', '{"categories":["category-place","category-city","category-country","category-continent","category-planet"]}', 5);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-nationality', 'section-character-identity', 'nationality', 'Nacionalidade', 'short_text', '{}', 6);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-occupation', 'section-character-identity', 'occupation', 'Ocupação', 'short_text', '{}', 7);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-social_position', 'section-character-identity', 'social_position', 'Posição social', 'short_text', '{}', 8);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-species', 'section-character-identity', 'species', 'Espécie ou classificação', 'short_text', '{}', 9);
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-character-appearance', 'template-character', 'appearance', 'Aparência', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-appearance_overview', 'section-character-appearance', 'appearance_overview', 'Descrição geral', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-height', 'section-character-appearance', 'height', 'Altura', 'short_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-physical_traits', 'section-character-appearance', 'physical_traits', 'Características físicas', 'long_text', '{}', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-face', 'section-character-appearance', 'face', 'Rosto', 'long_text', '{}', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-hair', 'section-character-appearance', 'hair', 'Cabelo', 'short_text', '{}', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-eyes', 'section-character-appearance', 'eyes', 'Olhos', 'short_text', '{}', 5);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-clothing', 'section-character-appearance', 'clothing', 'Vestimentas', 'long_text', '{}', 6);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-distinguishing_marks', 'section-character-appearance', 'distinguishing_marks', 'Marcas distintivas', 'long_text', '{}', 7);
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-character-personality', 'template-character', 'personality', 'Personalidade', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-temperament', 'section-character-personality', 'temperament', 'Temperamento', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-virtues', 'section-character-personality', 'virtues', 'Virtudes', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-flaws', 'section-character-personality', 'flaws', 'Defeitos', 'long_text', '{}', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-habits', 'section-character-personality', 'habits', 'Hábitos', 'long_text', '{}', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-likes', 'section-character-personality', 'likes', 'Gostos', 'long_text', '{}', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-dislikes', 'section-character-personality', 'dislikes', 'Aversões', 'long_text', '{}', 5);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-social_behavior', 'section-character-personality', 'social_behavior', 'Comportamento social', 'long_text', '{}', 6);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-quirks', 'section-character-personality', 'quirks', 'Manias', 'long_text', '{}', 7);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-behavioral_traits', 'section-character-personality', 'behavioral_traits', 'Características comportamentais', 'long_text', '{}', 8);
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-character-psychology', 'template-character', 'psychology', 'Psicologia', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-fears', 'section-character-psychology', 'fears', 'Medos', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-desires', 'section-character-psychology', 'desires', 'Desejos', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-needs', 'section-character-psychology', 'needs', 'Necessidades', 'long_text', '{}', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-motivations', 'section-character-psychology', 'motivations', 'Motivações', 'long_text', '{}', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-inner_conflicts', 'section-character-psychology', 'inner_conflicts', 'Conflitos internos', 'long_text', '{}', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-beliefs', 'section-character-psychology', 'beliefs', 'Crenças', 'long_text', '{}', 5);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-values', 'section-character-psychology', 'values', 'Valores', 'long_text', '{}', 6);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-contradictions', 'section-character-psychology', 'contradictions', 'Contradições', 'long_text', '{}', 7);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-insecurities', 'section-character-psychology', 'insecurities', 'Inseguranças', 'long_text', '{}', 8);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-defense_mechanisms', 'section-character-psychology', 'defense_mechanisms', 'Mecanismos de defesa', 'long_text', '{}', 9);
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-character-history', 'template-character', 'history', 'História', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-childhood', 'section-character-history', 'childhood', 'Infância', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-family', 'section-character-history', 'family', 'Família', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-education', 'section-character-history', 'education', 'Formação', 'long_text', '{}', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-key_experiences', 'section-character-history', 'key_experiences', 'Experiências importantes', 'long_text', '{}', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-defining_events', 'section-character-history', 'defining_events', 'Acontecimentos marcantes', 'long_text', '{}', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-past', 'section-character-history', 'past', 'Passado', 'long_text', '{}', 5);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-secrets', 'section-character-history', 'secrets', 'Segredos', 'long_text', '{}', 6);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-former_goals', 'section-character-history', 'former_goals', 'Objetivos anteriores', 'long_text', '{}', 7);
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-character-narrative', 'template-character', 'narrative', 'Narrativa', 5);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-narrative_role', 'section-character-narrative', 'narrative_role', 'Função narrativa', 'choice', '{"choices":[{"id":"role-1","label":"Protagonista"},{"id":"role-2","label":"Antagonista"},{"id":"role-3","label":"Coadjuvante"},{"id":"role-4","label":"Mentor"},{"id":"role-5","label":"Aliado"},{"id":"role-6","label":"Figurante"}]}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-importance', 'section-character-narrative', 'importance', 'Importância na história', 'choice', '{"choices":[{"id":"importance-1","label":"Principal"},{"id":"importance-2","label":"Secundária"},{"id":"importance-3","label":"Menor"}]}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-character_arc', 'section-character-narrative', 'character_arc', 'Arco de personagem', 'long_text', '{}', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-initial_state', 'section-character-narrative', 'initial_state', 'Estado inicial', 'long_text', '{}', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-development', 'section-character-narrative', 'development', 'Desenvolvimento', 'long_text', '{}', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-planned_final_state', 'section-character-narrative', 'planned_final_state', 'Estado final planejado', 'long_text', '{}', 5);
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-character-voice', 'template-character', 'voice', 'Voz e comunicação', 6);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-vocabulary', 'section-character-voice', 'vocabulary', 'Vocabulário', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-formality', 'section-character-voice', 'formality', 'Formalidade', 'choice', '{"choices":[{"id":"formality-1","label":"Muito formal"},{"id":"formality-2","label":"Formal"},{"id":"formality-3","label":"Neutra"},{"id":"formality-4","label":"Informal"},{"id":"formality-5","label":"Muito informal"}]}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-speech_rhythm', 'section-character-voice', 'speech_rhythm', 'Ritmo de fala', 'short_text', '{}', 2);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-catchphrases', 'section-character-voice', 'catchphrases', 'Expressões recorrentes', 'text_list', '{}', 3);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-accent', 'section-character-voice', 'accent', 'Sotaque', 'short_text', '{}', 4);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-communication_style', 'section-character-voice', 'communication_style', 'Maneira de se comunicar', 'long_text', '{}', 5);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-character-dialogue_traits', 'section-character-voice', 'dialogue_traits', 'Características de diálogo', 'long_text', '{}', 6);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-character', 'Personagem', 'character', 'characters', 'template-character', 0, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-place', 'Lugar', 'place', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-place-general', 'template-place', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-place-description', 'section-place-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-place-traits', 'section-place-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-place-history', 'section-place-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-place', 'Lugar', 'place', 'world', 'template-place', 1, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-city', 'Cidade', 'city', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-city-general', 'template-city', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-city-description', 'section-city-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-city-traits', 'section-city-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-city-history', 'section-city-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-city', 'Cidade', 'city', 'world', 'template-city', 2, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-country', 'País', 'country', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-country-general', 'template-country', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-country-description', 'section-country-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-country-traits', 'section-country-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-country-history', 'section-country-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-country', 'País', 'country', 'world', 'template-country', 3, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-continent', 'Continente', 'continent', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-continent-general', 'template-continent', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-continent-description', 'section-continent-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-continent-traits', 'section-continent-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-continent-history', 'section-continent-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-continent', 'Continente', 'continent', 'world', 'template-continent', 4, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-planet', 'Planeta', 'planet', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-planet-general', 'template-planet', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-planet-description', 'section-planet-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-planet-traits', 'section-planet-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-planet-history', 'section-planet-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-planet', 'Planeta', 'planet', 'world', 'template-planet', 5, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-organization', 'Organização', 'organization', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-organization-general', 'template-organization', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-organization-description', 'section-organization-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-organization-traits', 'section-organization-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-organization-history', 'section-organization-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-organization', 'Organização', 'organization', 'world', 'template-organization', 6, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-faction', 'Facção', 'faction', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-faction-general', 'template-faction', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-faction-description', 'section-faction-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-faction-traits', 'section-faction-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-faction-history', 'section-faction-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-faction', 'Facção', 'faction', 'world', 'template-faction', 7, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-culture', 'Cultura', 'culture', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-culture-general', 'template-culture', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-culture-description', 'section-culture-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-culture-traits', 'section-culture-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-culture-history', 'section-culture-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-culture', 'Cultura', 'culture', 'world', 'template-culture', 8, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-civilization', 'Civilização', 'civilization', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-civilization-general', 'template-civilization', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-civilization-description', 'section-civilization-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-civilization-traits', 'section-civilization-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-civilization-history', 'section-civilization-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-civilization', 'Civilização', 'civilization', 'world', 'template-civilization', 9, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-religion', 'Religião', 'religion', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-religion-general', 'template-religion', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-religion-description', 'section-religion-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-religion-traits', 'section-religion-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-religion-history', 'section-religion-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-religion', 'Religião', 'religion', 'world', 'template-religion', 10, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-species', 'Espécie', 'species', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-species-general', 'template-species', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-species-description', 'section-species-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-species-traits', 'section-species-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-species-history', 'section-species-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-species', 'Espécie', 'species', 'world', 'template-species', 11, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-creature', 'Criatura', 'creature', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-creature-general', 'template-creature', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-creature-description', 'section-creature-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-creature-traits', 'section-creature-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-creature-history', 'section-creature-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-creature', 'Criatura', 'creature', 'world', 'template-creature', 12, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-object', 'Objeto', 'object', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-object-general', 'template-object', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-object-description', 'section-object-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-object-traits', 'section-object-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-object-history', 'section-object-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-object', 'Objeto', 'object', 'world', 'template-object', 13, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-artifact', 'Artefato', 'artifact', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-artifact-general', 'template-artifact', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-artifact-description', 'section-artifact-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-artifact-traits', 'section-artifact-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-artifact-history', 'section-artifact-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-artifact', 'Artefato', 'artifact', 'world', 'template-artifact', 14, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-technology', 'Tecnologia', 'technology', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-technology-general', 'template-technology', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-technology-description', 'section-technology-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-technology-traits', 'section-technology-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-technology-history', 'section-technology-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-technology', 'Tecnologia', 'technology', 'world', 'template-technology', 15, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-power_system', 'Sistema de poderes', 'power_system', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-power_system-general', 'template-power_system', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-power_system-description', 'section-power_system-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-power_system-traits', 'section-power_system-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-power_system-history', 'section-power_system-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-power_system', 'Sistema de poderes', 'power_system', 'world', 'template-power_system', 16, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-concept', 'Conceito', 'concept', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-concept-general', 'template-concept', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-concept-description', 'section-concept-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-concept-traits', 'section-concept-general', 'traits', 'Características', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-concept-history', 'section-concept-general', 'history', 'História', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-concept', 'Conceito', 'concept', 'world', 'template-concept', 17, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO templates (id, name, built_in_key, created_at, updated_at) VALUES ('template-event', 'Acontecimento', 'event', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
INSERT INTO template_sections (id, template_id, key, title, position) VALUES ('section-event-general', 'template-event', 'general', 'Geral', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-event-description', 'section-event-general', 'description', 'Descrição', 'long_text', '{}', 0);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-event-causes', 'section-event-general', 'causes', 'Causas', 'long_text', '{}', 1);
INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) VALUES ('field-event-consequences', 'section-event-general', 'consequences', 'Consequências', 'long_text', '{}', 2);
INSERT INTO categories (id, name, built_in_key, group_key, template_id, position, created_at, updated_at) VALUES ('category-event', 'Acontecimento', 'event', 'world', 'template-event', 18, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');

-- Toda alteração conta para o backup automático (os prontos acima não).
CREATE TRIGGER templates_changed_on_insert AFTER INSERT ON templates
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER templates_changed_on_update AFTER UPDATE ON templates
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER templates_changed_on_delete AFTER DELETE ON templates
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER template_sections_changed_on_insert AFTER INSERT ON template_sections
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER template_sections_changed_on_update AFTER UPDATE ON template_sections
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER template_fields_changed_on_insert AFTER INSERT ON template_fields
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER template_fields_changed_on_update AFTER UPDATE ON template_fields
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER categories_changed_on_insert AFTER INSERT ON categories
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER categories_changed_on_update AFTER UPDATE ON categories
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER categories_changed_on_delete AFTER DELETE ON categories
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entities_changed_on_insert AFTER INSERT ON entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entities_changed_on_update AFTER UPDATE ON entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entities_changed_on_delete AFTER DELETE ON entities
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entity_aliases_changed_on_insert AFTER INSERT ON entity_aliases
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entity_aliases_changed_on_delete AFTER DELETE ON entity_aliases
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entity_values_changed_on_insert AFTER INSERT ON entity_values
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entity_values_changed_on_update AFTER UPDATE ON entity_values
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entity_values_changed_on_delete AFTER DELETE ON entity_values
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entity_hidden_sections_changed_on_insert AFTER INSERT ON entity_hidden_sections
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER entity_hidden_sections_changed_on_delete AFTER DELETE ON entity_hidden_sections
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
