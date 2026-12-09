-- Banco de cada projeto (project.db): identidade do projeto e versão do formato.
-- Tabela de linha única; as tabelas de conteúdo entram a partir da FASE 1.
CREATE TABLE project_meta (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL CHECK (length(trim(name)) > 0),
  format_version INTEGER NOT NULL,
  created_with   TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
) STRICT;
