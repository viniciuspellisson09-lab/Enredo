-- Livros de um projeto e a árvore do manuscrito de cada livro (decisão D6):
-- parte → capítulo → cena, com partes e cenas opcionais.

CREATE TABLE books (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL CHECK (length(trim(title)) > 0),
    subtitle    TEXT NOT NULL DEFAULT '',
    genre       TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    -- Ordem entre os livros que não estão na lixeira, a partir de zero.
    position    INTEGER NOT NULL CHECK (position >= 0),
    archived_at TEXT,
    -- Lixeira do projeto: preenchido enquanto o livro está nela.
    deleted_at  TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
) STRICT;

CREATE TABLE manuscript_nodes (
    id           TEXT PRIMARY KEY,
    book_id      TEXT NOT NULL REFERENCES books (id) ON DELETE RESTRICT,
    -- Nulo para itens na raiz do livro.
    parent_id    TEXT REFERENCES manuscript_nodes (id) ON DELETE RESTRICT,
    kind         TEXT NOT NULL CHECK (kind IN ('part', 'chapter', 'scene')),
    title        TEXT NOT NULL DEFAULT '',
    summary      TEXT NOT NULL DEFAULT '',
    -- Ordem entre os irmãos que não estão na lixeira, a partir de zero. Um
    -- item na lixeira guarda a posição que tinha, para voltar perto dela.
    position     INTEGER NOT NULL CHECK (position >= 0),
    -- Lixeira do projeto. `deleted_with` é o item cuja exclusão levou este
    -- junto: o próprio id, o de um ancestral ou o do livro. Restaurar aquele
    -- item traz de volta exatamente o que saiu com ele.
    deleted_at   TEXT,
    deleted_with TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    CHECK (parent_id IS NULL OR parent_id <> id),
    CHECK (kind <> 'part' OR parent_id IS NULL),
    CHECK (kind <> 'scene' OR parent_id IS NOT NULL),
    CHECK ((deleted_at IS NULL) = (deleted_with IS NULL))
) STRICT;

CREATE INDEX manuscript_nodes_by_parent ON manuscript_nodes (book_id, parent_id, position);
CREATE INDEX manuscript_nodes_by_deletion ON manuscript_nodes (deleted_with)
    WHERE deleted_with IS NOT NULL;
