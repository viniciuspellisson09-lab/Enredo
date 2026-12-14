-- Histórico de versões de cada texto e marca de sessão aberta (etapa 1.4).

CREATE TABLE document_versions (
    id             TEXT PRIMARY KEY,
    -- A versão pertence ao texto e o acompanha quando ele muda de item (por
    -- exemplo, do capítulo para a primeira cena). Some com o texto.
    document_id    TEXT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    -- Revisão do texto que a versão guarda.
    revision       INTEGER NOT NULL CHECK (revision >= 1),
    content        TEXT NOT NULL CHECK (json_valid(content)),
    schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
    word_count     INTEGER NOT NULL CHECK (word_count >= 0),
    char_count     INTEGER NOT NULL CHECK (char_count >= 0),
    content_hash   TEXT NOT NULL CHECK (length(content_hash) = 64),
    -- auto: criada sozinha; manual: pedida pelo autor, com nome;
    -- before_restore: o texto como estava antes de uma restauração;
    -- before_replace: antes de uma substituição em massa (etapa 1.6).
    kind           TEXT NOT NULL
                   CHECK (kind IN ('auto', 'manual', 'before_restore', 'before_replace')),
    label          TEXT NOT NULL DEFAULT '',
    created_at     TEXT NOT NULL
) STRICT;

CREATE INDEX document_versions_by_document ON document_versions (document_id, created_at);

-- Linha única enquanto o projeto está aberto. Se ela ainda existe ao abrir,
-- a sessão anterior não foi encerrada normalmente.
CREATE TABLE project_session (
    id          INTEGER PRIMARY KEY CHECK (id = 1),
    started_at  TEXT NOT NULL,
    app_version TEXT NOT NULL
) STRICT;
