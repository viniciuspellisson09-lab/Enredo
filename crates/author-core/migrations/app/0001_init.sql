-- Banco do aplicativo (app.db): preferências globais.
-- O catálogo de projetos entra na FASE 1.
CREATE TABLE app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL CHECK (json_valid(value)),
  updated_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
