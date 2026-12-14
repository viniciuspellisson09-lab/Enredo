-- Comentários e notas do autor sobre um texto (etapa 1.6).
--
-- Um comentário é ancorado no texto por uma marca `comment` no JSON do
-- documento, que guarda o id daqui. Se o trecho for apagado, a marca some e o
-- comentário continua aqui, "órfão", até o autor resolver ou excluir. Uma
-- nota é uma anotação do autor sobre o texto inteiro, sem âncora.
--
-- Fica ligado ao item (como `documents.node_id`), porque um comentário pode
-- nascer antes do primeiro salvamento do texto.

CREATE TABLE comments (
    id          TEXT PRIMARY KEY,
    node_id     TEXT NOT NULL REFERENCES manuscript_nodes (id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('comment', 'note')),
    body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
    -- Trecho comentado no momento da criação, para reconhecer um órfão.
    quote       TEXT NOT NULL DEFAULT '' CHECK (length(quote) <= 300),
    resolved_at TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
) STRICT;

CREATE INDEX comments_by_node ON comments (node_id, created_at);

CREATE TRIGGER comments_changed_on_insert AFTER INSERT ON comments
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER comments_changed_on_update AFTER UPDATE ON comments
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER comments_changed_on_delete AFTER DELETE ON comments
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
