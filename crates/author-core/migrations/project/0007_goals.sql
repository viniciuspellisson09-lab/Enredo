-- Metas de escrita (FASE 1, etapa 1.6).
-- Meta de palavras de cada livro; nula quando o autor não definiu.
ALTER TABLE books ADD COLUMN word_goal INTEGER
    CHECK (word_goal IS NULL OR word_goal BETWEEN 1 AND 10000000);
-- Meta diária de palavras do projeto; nula quando o autor não definiu.
ALTER TABLE project_meta ADD COLUMN daily_word_goal INTEGER
    CHECK (daily_word_goal IS NULL OR daily_word_goal BETWEEN 1 AND 100000);
-- Palavras escritas por dia (data local, AAAA-MM-DD): soma da diferença de
-- palavras de cada salvamento. Pode ficar negativa num dia de cortes.
CREATE TABLE writing_days (
    day TEXT PRIMARY KEY CHECK (length(day) = 10),
    words INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
