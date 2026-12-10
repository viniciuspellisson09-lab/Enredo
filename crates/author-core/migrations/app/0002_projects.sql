-- Catálogo de projetos da biblioteca.
--
-- A fonte da verdade de cada projeto é o `project_meta` do seu `project.db`.
-- Esta tabela é um índice para listar a biblioteca sem abrir cada projeto, e
-- pode ser reconstruída a partir das pastas em `library/`.
CREATE TABLE projects (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL CHECK (length(trim(name)) > 0),
  -- Nome da pasta dentro de `library/`. Não muda quando o projeto é renomeado.
  folder_name    TEXT NOT NULL UNIQUE CHECK (length(folder_name) > 0),
  description    TEXT NOT NULL DEFAULT '',
  genre          TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  last_opened_at TEXT,
  archived_at    TEXT
) STRICT;
