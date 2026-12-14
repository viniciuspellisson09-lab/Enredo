-- Configuração de edição por livro (etapa 5.2).
-- Livros antigos sem linha aqui recebem padrões vazios no núcleo.
-- Nenhum caminho absoluto ou arquivo exportado é gravado neste banco.

CREATE TABLE publication_editions (
    book_id        TEXT PRIMARY KEY REFERENCES books (id) ON DELETE CASCADE,
    schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
    template       TEXT NOT NULL DEFAULT 'novel' CHECK (template IN ('novel', 'critique')),
    author         TEXT NOT NULL DEFAULT '',
    scene_titles   INTEGER NOT NULL DEFAULT 0 CHECK (scene_titles IN (0, 1)),
    cover_asset_id TEXT REFERENCES assets (id) ON DELETE SET NULL,
    payload        TEXT NOT NULL,
    updated_at     TEXT NOT NULL
) STRICT;

CREATE TRIGGER publication_edition_added AFTER INSERT ON publication_editions
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER publication_edition_changed AFTER UPDATE ON publication_editions
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER publication_edition_removed AFTER DELETE ON publication_editions
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
