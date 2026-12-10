-- Capas do projeto e dos livros (etapa 1.7).
--
-- O arquivo fica em `assets/` com o nome formado pelo SHA-256 do conteúdo e
-- a extensão do formato; a mesma imagem usada duas vezes é guardada uma vez.

CREATE TABLE assets (
    id          TEXT PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('cover')),
    file_name   TEXT NOT NULL UNIQUE CHECK (length(file_name) BETWEEN 68 AND 69),
    mime        TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
    sha256      TEXT NOT NULL UNIQUE CHECK (length(sha256) = 64),
    byte_size   INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
    width       INTEGER NOT NULL CHECK (width >= 1),
    height      INTEGER NOT NULL CHECK (height >= 1),
    created_at  TEXT NOT NULL
) STRICT;

ALTER TABLE project_meta ADD COLUMN cover_asset_id TEXT REFERENCES assets (id);
ALTER TABLE books ADD COLUMN cover_asset_id TEXT REFERENCES assets (id);

CREATE TRIGGER assets_changed_on_insert AFTER INSERT ON assets
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER assets_changed_on_delete AFTER DELETE ON assets
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
