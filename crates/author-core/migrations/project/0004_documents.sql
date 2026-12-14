-- Texto dos itens do manuscrito. Só as folhas têm texto: uma cena, ou um
-- capítulo sem cenas (decisão D6). Um texto nunca salvo não tem linha aqui.

CREATE TABLE documents (
    id             TEXT PRIMARY KEY,
    -- O texto pertence ao item e é apagado junto quando o item é apagado de
    -- vez. Na lixeira, o texto continua aqui, intacto.
    node_id        TEXT NOT NULL UNIQUE REFERENCES manuscript_nodes (id) ON DELETE CASCADE,
    -- JSON estruturado do editor, já conferido pelo núcleo. Nunca HTML.
    content        TEXT NOT NULL CHECK (json_valid(content)),
    schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
    -- Sobe a cada salvamento. Um salvamento baseado em revisão antiga é recusado.
    revision       INTEGER NOT NULL CHECK (revision >= 1),
    word_count     INTEGER NOT NULL CHECK (word_count >= 0),
    char_count     INTEGER NOT NULL CHECK (char_count >= 0),
    -- SHA-256 de `content`, em hexadecimal.
    content_hash   TEXT NOT NULL CHECK (length(content_hash) = 64),
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
) STRICT;
