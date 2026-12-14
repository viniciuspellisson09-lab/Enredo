-- Contador de alterações do projeto, para o backup automático saber se há
-- algo novo desde o último backup. Os gatilhos somam 1 a cada alteração em
-- livros, estrutura, textos e dados do projeto. O histórico de versões e a
-- marca de sessão não contam: não são trabalho novo do autor.

CREATE TABLE project_changes (
    id                  INTEGER PRIMARY KEY CHECK (id = 1),
    -- Sobe a cada alteração.
    counter             INTEGER NOT NULL CHECK (counter >= 0),
    -- Valor de `counter` no último backup automático (ou de fechamento).
    backed_up           INTEGER NOT NULL DEFAULT 0 CHECK (backed_up >= 0),
    -- Instante do último backup automático, ISO 8601 em UTC.
    last_auto_backup_at TEXT
) STRICT;

-- Projetos que já existem contam como alterados: ganham um backup na
-- primeira oportunidade.
INSERT INTO project_changes (id, counter, backed_up) VALUES (1, 1, 0);

CREATE TRIGGER books_changed_on_insert AFTER INSERT ON books
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER books_changed_on_update AFTER UPDATE ON books
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER books_changed_on_delete AFTER DELETE ON books
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER nodes_changed_on_insert AFTER INSERT ON manuscript_nodes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER nodes_changed_on_update AFTER UPDATE ON manuscript_nodes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER nodes_changed_on_delete AFTER DELETE ON manuscript_nodes
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER documents_changed_on_insert AFTER INSERT ON documents
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER documents_changed_on_update AFTER UPDATE ON documents
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER documents_changed_on_delete AFTER DELETE ON documents
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

CREATE TRIGGER meta_changed_on_update AFTER UPDATE ON project_meta
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
