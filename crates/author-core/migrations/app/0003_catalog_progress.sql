-- Capa e progresso de cada projeto no catálogo (etapa 1.7), para a
-- Biblioteca não precisar abrir cada projeto. É só um índice: o valor certo
-- está no projeto e é copiado para cá ao fechá-lo e ao trocar a capa.

-- Arquivo da capa em `assets/` do projeto (`<sha256>.<ext>`), ou nulo.
ALTER TABLE projects ADD COLUMN cover_file TEXT;
-- Palavras de todos os livros visíveis do projeto.
ALTER TABLE projects ADD COLUMN word_count INTEGER NOT NULL DEFAULT 0 CHECK (word_count >= 0);
-- Soma das metas dos livros visíveis que têm meta, ou nulo.
ALTER TABLE projects ADD COLUMN word_goal INTEGER CHECK (word_goal IS NULL OR word_goal >= 1);
