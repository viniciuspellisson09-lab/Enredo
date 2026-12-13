-- A ausência de uma linha herda o estado da ficha. Sem classificação
-- na ficha, todo o material anterior continua "A classificar".
CREATE TABLE canon_labels (
    entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
    target TEXT NOT NULL, -- '' = ficha, 'summary' = resumo, ou ID do campo
    status TEXT NOT NULL CHECK (status IN ('unclassified','canon','provisional','proposal','deprecated')),
    PRIMARY KEY (entity_id, target)
) STRICT;

CREATE TRIGGER canon_label_added AFTER INSERT ON canon_labels
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER canon_label_changed AFTER UPDATE ON canon_labels
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
CREATE TRIGGER canon_label_removed AFTER DELETE ON canon_labels
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;

-- A decisão sobre cada conflito fica com as duas evidências no turno.
CREATE TRIGGER ai_turn_reviewed AFTER UPDATE OF payload ON ai_turns
BEGIN UPDATE project_changes SET counter = counter + 1 WHERE id = 1; END;
