# Enredo · Relatório da Etapa 6.1 (Integridade das obras)

**Base 0.5.7 · Windows x64 · 14 de dezembro de 2026**

A etapa **6.1 · Integridade das obras** comprova, com testes repetíveis sobre
bancos SQLite e arquivos reais em disco, que obras criadas no Enredo e backups
de versões anteriores sobrevivem à edição, histórico de versões, lixeira,
encerramento abrupto do processo, migração de esquema e restauração em perfis
separados, sem alterar os backups originais.

## O que foi entregue

Suíte de integração pública em [`crates/author-core/tests/integrity.rs`](../../crates/author-core/tests/integrity.rs),
executada exclusivamente pela API pública de `author-core`, sem novas
dependências:

1. **Da página em branco ao backup, versões, lixeira, encerramento abrupto e perfil separado**
   (`blank_page_to_backup_versions_trash_crash_and_separate_profile_restore`):
   - Cria projeto, livro, parte, capítulo e cenas com acentuação e formatação rica.
   - Cria versão manual, edita a cena e restaura a versão anterior.
   - Envia cena para a lixeira e recupera preservando conteúdo e ordem de leitura.
   - Cria fichas, tags, relação entre fichas, anexo PNG importado e nota vinculada com anexo.
   - Configura a edição de publicação (modelo, autor, dedicatória, créditos e elementos de abertura).
   - Gera backup manual `.enredo`, realiza nova edição salva e encerra o núcleo abruptamente (`drop` sem `close`).
   - Reabre no mesmo perfil: confirma sobrevivência da edição pós-backup, aviso de sessão anterior e integridade estrutural.
   - Restaura o backup em um segundo perfil completamente isolado e compara um snapshot canônico completo (livros, árvore/ordem, textos, versões, fichas, relações, anexos com SHA-256, notas e edição de publicação).
   - Confirma por tamanho e SHA-256 que o arquivo `.enredo` original permaneceu intocado.

2. **Restauração e migração de backups de versões anteriores em perfis separados**
   (`legacy_schema_backups_restore_migrate_and_roundtrip_without_altering_originals`):
   - Constrói backups `.enredo` reais nos esquemas legados **13** (fase 2, `0.2.5`) e **23** (fase 4, `0.4.7`), aplicando apenas as migrações `0001..=N` e populando texto, fichas, relação e anexo PNG.
   - Restaura cada backup em um perfil separado, executa migração automática ao abrir e valida estrutura, texto, relação, anexo e edição de publicação.
   - Edita a cena migrada, cria nova versão, configura a edição de publicação e gera um novo backup no esquema atual.
   - Restaura o novo backup em um terceiro perfil isolado e comprova igualdade total do snapshot.
   - Confirma por tamanho e SHA-256 que os backups legados originais não sofreram nenhuma alteração.

3. **Recuperação diante de falhas, bloqueios e sobras de interrupção**
   (`recovery_preserves_originals_on_corruption_blocked_destination_and_interrupted_temp`):
   - Exporta TXT, marca o arquivo de destino como somente leitura e confirma que nova tentativa é recusada sem alterar o original.
   - Recusa backup `.enredo` adulterado (`BackupProblem::NotAnArchive`) sem criar projeto parcial.
   - Simula sobra antiga `.backup-interrompido.db` + encerramento abrupto, confirma limpeza automática ao reabrir e comprova ida e volta íntegra pelo backup original sem modificá-lo.

## Verificações executadas

| Comando                                                                      | Resultado                                                                 |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `cargo test -p author-core --test integrity -- --nocapture`                  | 3/3 aprovados (12,22 s)                                                   |
| `cargo fmt --all -- --check`                                                 | Aprovado                                                                  |
| `cargo clippy --workspace --all-targets -- -D warnings`                      | Aprovado (0 avisos)                                                       |
| `cargo test --workspace`                                                     | 386 aprovados, 0 falhas (5 benchmarks de desempenho ignorados por padrão) |
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck` / `pnpm bindings:check` | Aprovados                                                                 |

_Observação:_ `pnpm test` (`vitest run`) excedeu o tempo limite neste terminal Windows antes de listar os arquivos de teste; nenhuma linha do frontend foi alterada nesta etapa.

## O que falta para aceite manual no Windows

- Repetir o percurso interativo na janela instalada do Enredo em um perfil separado com um backup real de versão anterior, verificando visualmente abertura, edição e novo backup.
