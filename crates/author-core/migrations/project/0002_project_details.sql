-- Informações gerais do projeto, exibidas na biblioteca.
ALTER TABLE project_meta ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE project_meta ADD COLUMN genre TEXT NOT NULL DEFAULT '';
-- Projeto arquivado: fica fora da lista principal da biblioteca.
ALTER TABLE project_meta ADD COLUMN archived_at TEXT;
