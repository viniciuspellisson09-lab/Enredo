-- Pesquisa interna do projeto (FASE 2, etapa 2.7).
--
-- `search_index` é um índice de texto completo (FTS5) com o título e o texto
-- de cada item que a busca encontra: capítulos e cenas, fichas (de todas as
-- categorias, acontecimentos inclusive), relações e notas. Sem diferença de
-- maiúsculas nem de acentos (`remove_diacritics 2`). Cada linha do índice tem
-- o mesmo rowid da linha de `search_docs`, que diz o que ela é.
--
-- Gatilhos nas tabelas de origem anotam em `search_dirty` o que mudou, na
-- mesma transação de cada alteração, venha de onde vier (tela, restauração,
-- migração). O núcleo refaz essas linhas do índice antes de cada busca; o
-- texto é tirado do JSON do editor pelo núcleo, não por SQL. O índice inteiro
-- pode ser refeito a partir dos dados a qualquer momento.
--
-- Nenhuma destas tabelas conta como alteração do autor (não há gatilhos de
-- `project_changes` nelas).
--
-- Os gatilhos usam `WHERE NOT EXISTS` e não `INSERT OR IGNORE`: num gatilho,
-- a regra de conflito do comando de fora (um UPSERT, por exemplo) substitui a
-- do gatilho, e a anotação repetida falharia.

CREATE TABLE search_docs (
    id        INTEGER PRIMARY KEY,
    kind      TEXT NOT NULL CHECK (kind IN ('node', 'entity', 'relationship', 'note')),
    target_id TEXT NOT NULL,
    UNIQUE (kind, target_id)
) STRICT;

CREATE VIRTUAL TABLE search_index USING fts5 (
    title,
    body,
    tokenize = 'unicode61 remove_diacritics 2',
    prefix = '2 3'
);

CREATE TABLE search_dirty (
    kind      TEXT NOT NULL CHECK (kind IN ('node', 'entity', 'relationship', 'note')),
    target_id TEXT NOT NULL,
    PRIMARY KEY (kind, target_id)
) STRICT, WITHOUT ROWID;

-- Capítulos, cenas e o texto deles.
CREATE TRIGGER search_mark_node_insert AFTER INSERT ON manuscript_nodes
BEGIN
    INSERT INTO search_dirty SELECT 'node', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'node' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_node_update AFTER UPDATE OF title, summary ON manuscript_nodes
BEGIN
    INSERT INTO search_dirty SELECT 'node', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'node' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_node_delete AFTER DELETE ON manuscript_nodes
BEGIN
    INSERT INTO search_dirty SELECT 'node', OLD.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'node' AND target_id = OLD.id);
END;
CREATE TRIGGER search_mark_document_insert AFTER INSERT ON documents
BEGIN
    INSERT INTO search_dirty SELECT 'node', NEW.node_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'node' AND target_id = NEW.node_id);
END;
CREATE TRIGGER search_mark_document_update AFTER UPDATE OF content ON documents
BEGIN
    INSERT INTO search_dirty SELECT 'node', NEW.node_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'node' AND target_id = NEW.node_id);
END;
CREATE TRIGGER search_mark_document_delete AFTER DELETE ON documents
BEGIN
    INSERT INTO search_dirty SELECT 'node', OLD.node_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'node' AND target_id = OLD.node_id);
END;

-- Fichas: nome, resumo, apelidos, valores dos campos e tags.
CREATE TRIGGER search_mark_entity_insert AFTER INSERT ON entities
BEGIN
    INSERT INTO search_dirty SELECT 'entity', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_entity_update AFTER UPDATE OF name, summary ON entities
BEGIN
    INSERT INTO search_dirty SELECT 'entity', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_entity_delete AFTER DELETE ON entities
BEGIN
    INSERT INTO search_dirty SELECT 'entity', OLD.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = OLD.id);
END;
CREATE TRIGGER search_mark_alias_insert AFTER INSERT ON entity_aliases
BEGIN
    INSERT INTO search_dirty SELECT 'entity', NEW.entity_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = NEW.entity_id);
END;
CREATE TRIGGER search_mark_alias_delete AFTER DELETE ON entity_aliases
BEGIN
    INSERT INTO search_dirty SELECT 'entity', OLD.entity_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = OLD.entity_id);
END;
CREATE TRIGGER search_mark_value_insert AFTER INSERT ON entity_values
BEGIN
    INSERT INTO search_dirty SELECT 'entity', NEW.entity_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = NEW.entity_id);
END;
CREATE TRIGGER search_mark_value_update AFTER UPDATE ON entity_values
BEGIN
    INSERT INTO search_dirty SELECT 'entity', NEW.entity_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = NEW.entity_id);
END;
CREATE TRIGGER search_mark_value_delete AFTER DELETE ON entity_values
BEGIN
    INSERT INTO search_dirty SELECT 'entity', OLD.entity_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'entity' AND target_id = OLD.entity_id);
END;

-- Relações e os momentos da evolução delas.
CREATE TRIGGER search_mark_relationship_insert AFTER INSERT ON relationships
BEGIN
    INSERT INTO search_dirty SELECT 'relationship', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'relationship' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_relationship_update AFTER UPDATE ON relationships
BEGIN
    INSERT INTO search_dirty SELECT 'relationship', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'relationship' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_relationship_delete AFTER DELETE ON relationships
BEGIN
    INSERT INTO search_dirty SELECT 'relationship', OLD.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'relationship' AND target_id = OLD.id);
END;
CREATE TRIGGER search_mark_point_insert AFTER INSERT ON relationship_points
BEGIN
    INSERT INTO search_dirty SELECT 'relationship', NEW.relationship_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'relationship' AND target_id = NEW.relationship_id);
END;
CREATE TRIGGER search_mark_point_update AFTER UPDATE ON relationship_points
BEGIN
    INSERT INTO search_dirty SELECT 'relationship', NEW.relationship_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'relationship' AND target_id = NEW.relationship_id);
END;
CREATE TRIGGER search_mark_point_delete AFTER DELETE ON relationship_points
BEGIN
    INSERT INTO search_dirty SELECT 'relationship', OLD.relationship_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'relationship' AND target_id = OLD.relationship_id);
END;

-- Notas, os títulos dos links delas e as tags.
CREATE TRIGGER search_mark_note_insert AFTER INSERT ON notes
BEGIN
    INSERT INTO search_dirty SELECT 'note', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'note' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_note_update AFTER UPDATE OF title, category, content ON notes
BEGIN
    INSERT INTO search_dirty SELECT 'note', NEW.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'note' AND target_id = NEW.id);
END;
CREATE TRIGGER search_mark_note_delete AFTER DELETE ON notes
BEGIN
    INSERT INTO search_dirty SELECT 'note', OLD.id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'note' AND target_id = OLD.id);
END;
CREATE TRIGGER search_mark_note_url_insert AFTER INSERT ON note_urls
BEGIN
    INSERT INTO search_dirty SELECT 'note', NEW.note_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'note' AND target_id = NEW.note_id);
END;
CREATE TRIGGER search_mark_note_url_update AFTER UPDATE ON note_urls
BEGIN
    INSERT INTO search_dirty SELECT 'note', NEW.note_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'note' AND target_id = NEW.note_id);
END;
CREATE TRIGGER search_mark_note_url_delete AFTER DELETE ON note_urls
BEGIN
    INSERT INTO search_dirty SELECT 'note', OLD.note_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = 'note' AND target_id = OLD.note_id);
END;
CREATE TRIGGER search_mark_tagging_insert AFTER INSERT ON taggings
WHEN NEW.target_kind IN ('entity', 'note')
BEGIN
    INSERT INTO search_dirty SELECT NEW.target_kind, NEW.target_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = NEW.target_kind AND target_id = NEW.target_id);
END;
CREATE TRIGGER search_mark_tagging_delete AFTER DELETE ON taggings
WHEN OLD.target_kind IN ('entity', 'note')
BEGIN
    INSERT INTO search_dirty SELECT OLD.target_kind, OLD.target_id
    WHERE NOT EXISTS (SELECT 1 FROM search_dirty WHERE kind = OLD.target_kind AND target_id = OLD.target_id);
END;

-- O que já existe entra no índice na primeira busca.
INSERT OR IGNORE INTO search_dirty SELECT 'node', id FROM manuscript_nodes;
INSERT OR IGNORE INTO search_dirty SELECT 'entity', id FROM entities;
INSERT OR IGNORE INTO search_dirty SELECT 'relationship', id FROM relationships;
INSERT OR IGNORE INTO search_dirty SELECT 'note', id FROM notes;
