-- Notas, acervo de arquivos e tags (etapa 2.5 → 2.6).
--
-- `assets` é refeita para aceitar os tipos do acervo (documentos e áudio,
-- até 50 MB, sem dimensões) e os dados do autor (nome, pasta, origem,
-- descrição, lixeira). As capas continuam como `kind = 'cover'`, geridas
-- sozinhas e fora do acervo; um arquivo importado é `kind = 'file'`.
--
-- Capas de projeto e de livro e imagens de fichas apontam para `assets`.
-- Para trocar a tabela sem quebrar essas chaves, as referências são
-- guardadas, esvaziadas e devolvidas com os mesmos ids. O contador de
-- alterações volta ao valor de antes: a troca não é uma alteração do autor.

PRAGMA defer_foreign_keys = ON;

CREATE TABLE migration_0013_refs (
    owner       TEXT NOT NULL,
    id          TEXT NOT NULL,
    asset_id    TEXT NOT NULL
) STRICT;

INSERT INTO migration_0013_refs (owner, id, asset_id)
SELECT 'meta', id, cover_asset_id FROM project_meta WHERE cover_asset_id IS NOT NULL
UNION ALL
SELECT 'book', id, cover_asset_id FROM books WHERE cover_asset_id IS NOT NULL
UNION ALL
SELECT 'entity', id, image_asset_id FROM entities WHERE image_asset_id IS NOT NULL;

CREATE TABLE migration_0013_counter (counter INTEGER NOT NULL) STRICT;
INSERT INTO migration_0013_counter (counter) SELECT counter FROM project_changes WHERE id = 1;

UPDATE project_meta SET cover_asset_id = NULL WHERE cover_asset_id IS NOT NULL;
UPDATE books SET cover_asset_id = NULL WHERE cover_asset_id IS NOT NULL;
UPDATE entities SET image_asset_id = NULL WHERE image_asset_id IS NOT NULL;

CREATE TABLE asset_folders (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    position    INTEGER NOT NULL CHECK (position >= 0),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
) STRICT;

CREATE TABLE assets_rebuilt (
    id          TEXT PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('cover', 'file')),
    file_name   TEXT NOT NULL UNIQUE CHECK (length(file_name) BETWEEN 67 AND 69),
    mime        TEXT NOT NULL CHECK (mime IN (
                    'image/png', 'image/jpeg', 'image/webp',
                    'application/pdf', 'text/plain', 'text/markdown',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'application/vnd.oasis.opendocument.text',
                    'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4')),
    sha256      TEXT NOT NULL UNIQUE CHECK (length(sha256) = 64),
    byte_size   INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 52428800),
    width       INTEGER CHECK (width IS NULL OR width >= 1),
    height      INTEGER CHECK (height IS NULL OR height >= 1),
    name        TEXT NOT NULL DEFAULT '' CHECK (length(name) <= 255),
    folder_id   TEXT REFERENCES asset_folders (id) ON DELETE SET NULL,
    source      TEXT NOT NULL DEFAULT '' CHECK (length(source) <= 500),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    deleted_at  TEXT,
    CHECK ((width IS NULL) = (height IS NULL)),
    CHECK (kind = 'file' OR width IS NOT NULL)
) STRICT;

INSERT INTO assets_rebuilt (id, kind, file_name, mime, sha256, byte_size, width, height,
                            created_at, updated_at)
SELECT id, kind, file_name, mime, sha256, byte_size, width, height, created_at, created_at
FROM assets;

DROP TABLE assets;
ALTER TABLE assets_rebuilt RENAME TO assets;

CREATE INDEX assets_by_folder ON assets (folder_id);

UPDATE project_meta SET cover_asset_id = (SELECT asset_id FROM migration_0013_refs r
    WHERE r.owner = 'meta' AND r.id = project_meta.id)
WHERE id IN (SELECT id FROM migration_0013_refs WHERE owner = 'meta');
UPDATE books SET cover_asset_id = (SELECT asset_id FROM migration_0013_refs r
    WHERE r.owner = 'book' AND r.id = books.id)
WHERE id IN (SELECT id FROM migration_0013_refs WHERE owner = 'book');
UPDATE entities SET image_asset_id = (SELECT asset_id FROM migration_0013_refs r
    WHERE r.owner = 'entity' AND r.id = entities.id)
WHERE id IN (SELECT id FROM migration_0013_refs WHERE owner = 'entity');

UPDATE project_changes SET counter = (SELECT counter FROM migration_0013_counter) WHERE id = 1
    AND EXISTS (SELECT 1 FROM migration_0013_counter);
DROP TABLE migration_0013_refs;
DROP TABLE migration_0013_counter;

-- Tags: as mesmas para fichas, notas e arquivos. Uma tag sem uso é apagada.
CREATE TABLE tags (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(name) BETWEEN 1 AND 40),
    created_at  TEXT NOT NULL
) STRICT;

CREATE TABLE taggings (
    tag_id      TEXT NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    target_kind TEXT NOT NULL CHECK (target_kind IN ('entity', 'note', 'asset')),
    target_id   TEXT NOT NULL,
    PRIMARY KEY (tag_id, target_kind, target_id)
) STRICT;

CREATE INDEX taggings_by_target ON taggings (target_kind, target_id);

-- Notas: material de referência, fora das fichas.
CREATE TABLE notes (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    category    TEXT NOT NULL DEFAULT '' CHECK (length(category) <= 80),
    content     TEXT NOT NULL CHECK (json_valid(content)),
    word_count  INTEGER NOT NULL DEFAULT 0 CHECK (word_count >= 0),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    deleted_at  TEXT
) STRICT;

-- Fichas e capítulos/cenas associados a uma nota.
CREATE TABLE note_links (
    note_id     TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    entity_id   TEXT REFERENCES entities (id) ON DELETE CASCADE,
    node_id     TEXT REFERENCES manuscript_nodes (id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL,
    CHECK ((entity_id IS NULL) <> (node_id IS NULL))
) STRICT;

CREATE UNIQUE INDEX note_links_entity ON note_links (note_id, entity_id) WHERE entity_id IS NOT NULL;
CREATE UNIQUE INDEX note_links_node ON note_links (note_id, node_id) WHERE node_id IS NOT NULL;
CREATE INDEX note_links_by_entity ON note_links (entity_id);

-- Links externos de uma nota, guardados como texto.
CREATE TABLE note_urls (
    id          TEXT PRIMARY KEY,
    note_id     TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    position    INTEGER NOT NULL CHECK (position >= 0),
    title       TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 200),
    url         TEXT NOT NULL CHECK (length(url) BETWEEN 8 AND 2000
                    AND (url LIKE 'http://%' OR url LIKE 'https://%')),
    created_at  TEXT NOT NULL
) STRICT;

-- Arquivos do acervo ligados a fichas ou a notas (anexos, imagens de referência).
CREATE TABLE asset_links (
    asset_id    TEXT NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
    entity_id   TEXT REFERENCES entities (id) ON DELETE CASCADE,
    note_id     TEXT REFERENCES notes (id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL,
    CHECK ((entity_id IS NULL) <> (note_id IS NULL))
) STRICT;

CREATE UNIQUE INDEX asset_links_entity ON asset_links (asset_id, entity_id) WHERE entity_id IS NOT NULL;
CREATE UNIQUE INDEX asset_links_note ON asset_links (asset_id, note_id) WHERE note_id IS NOT NULL;
CREATE INDEX asset_links_by_entity ON asset_links (entity_id);
CREATE INDEX asset_links_by_note ON asset_links (note_id);

-- Contador de alterações (etapa 1.5): toda mudança conta.
CREATE TRIGGER assets_changed_on_insert AFTER INSERT ON assets
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER assets_changed_on_update AFTER UPDATE ON assets
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER assets_changed_on_delete AFTER DELETE ON assets
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER asset_folders_changed_on_insert AFTER INSERT ON asset_folders
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER asset_folders_changed_on_update AFTER UPDATE ON asset_folders
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER asset_folders_changed_on_delete AFTER DELETE ON asset_folders
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER tags_changed_on_insert AFTER INSERT ON tags
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER tags_changed_on_delete AFTER DELETE ON tags
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER taggings_changed_on_insert AFTER INSERT ON taggings
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER taggings_changed_on_delete AFTER DELETE ON taggings
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER notes_changed_on_insert AFTER INSERT ON notes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER notes_changed_on_update AFTER UPDATE ON notes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER notes_changed_on_delete AFTER DELETE ON notes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER note_links_changed_on_insert AFTER INSERT ON note_links
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER note_links_changed_on_delete AFTER DELETE ON note_links
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER note_urls_changed_on_insert AFTER INSERT ON note_urls
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER note_urls_changed_on_update AFTER UPDATE ON note_urls
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER note_urls_changed_on_delete AFTER DELETE ON note_urls
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER asset_links_changed_on_insert AFTER INSERT ON asset_links
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER asset_links_changed_on_delete AFTER DELETE ON asset_links
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
