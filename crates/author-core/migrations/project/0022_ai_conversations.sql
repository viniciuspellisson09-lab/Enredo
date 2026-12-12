-- Cada turno é uma troca completa. A fotografia das fontes é a da revisão,
-- mesmo que mais tarde a ficha mude ou o documento vá para a lixeira.
CREATE TABLE ai_conversations (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE ai_turns (
    sequence        INTEGER PRIMARY KEY,
    id              TEXT NOT NULL UNIQUE,
    conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    payload         TEXT NOT NULL CHECK (json_valid(payload))
) STRICT;
CREATE INDEX ai_turns_history ON ai_turns(conversation_id, sequence);

CREATE TRIGGER ai_turn_saved AFTER INSERT ON ai_turns
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER ai_conversation_deleted AFTER DELETE ON ai_conversations
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
