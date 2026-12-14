# Enredo · Relatório da Etapa 6.4 (Segurança e privacidade)

**Base 0.5.7 · Windows x64 · 14 de dezembro de 2026**

A etapa **6.4 · Segurança e privacidade** auditou a superfície de ataque do
Tauri, abertura de arquivos e links externos, restauração de backups, logs,
dependências, licenças e o comportamento de todos os provedores de IA diante de
seleção/desmarcação de fontes, IA desativada, isolamento entre dois projetos e
avaliação separada do histórico já salvo.

## 1. Superfície de ataque, arquivos, backups e logs

- **Permissões do Tauri e CSP** ([`src-tauri/src/security.rs`](../../src-tauri/src/security.rs),
  [`src-tauri/capabilities/main.json`](../../src-tauri/capabilities/main.json),
  [`src-tauri/tauri.conf.json`](../../src-tauri/tauri.conf.json)):
  - Os 6 testes automatizados de segurança em `enredo` confirmam que a
    capability se limita à janela `main`, concede exclusivamente comandos do
    próprio aplicativo (zero permissões `core:` ou de plugins), não inclui
    plugins de acesso direto (`sql`, `shell`, `fs`, `http`, `process`), mantém
    `withGlobalTauri` desligado e aplica CSP restrita (`default-src 'self'`,
    `script-src 'self'`, sem `https:`, sem `asset:`, sem `*`, sem `unsafe-eval`).
- **Abertura de arquivos, pastas e links**:
  - `asset_open` ([`src-tauri/src/commands/files.rs`](../../src-tauri/src/commands/files.rs),
    [`crates/author-core/src/application/files.rs`](../../crates/author-core/src/application/files.rs))
    aceita apenas IDs do acervo, exige `AssetGroup::Document` (nunca executáveis)
    e valida o nome físico como `<sha256_64_hex>.<ext>` dentro de `assets/`.
  - `note_url_open` ([`src-tauri/src/commands/notes.rs`](../../src-tauri/src/commands/notes.rs),
    [`crates/author-core/src/application/notes.rs`](../../crates/author-core/src/application/notes.rs))
    aceita apenas IDs de links salvos e revalida `http://` ou `https://`
    (rejeitando `javascript:`, `file:`, `data:`).
  - `publication_reveal`, `backups_open_folder` e `diagnostics_open_logs_folder`
    nunca recebem caminhos da interface.
- **Restauração de backups `.enredo`** ([`crates/author-core/src/infrastructure/backup_archive.rs`](../../crates/author-core/src/infrastructure/backup_archive.rs)):
  - `verify_backup` valida limites de entradas e tamanho total, bloqueia
    symlinks e caminhos fora da raiz (`enclosed_name()`), exige lista fechada de
    arquivos (`manifest.json`, `project.db`, `assets/<sha256>.<ext>`), extrai
    com `File::create_new` e confere tamanho e SHA-256 em fluxo.
- **Logs rotativos** ([`src-tauri/src/logging.rs`](../../src-tauri/src/logging.rs)):
  - Zero chamadas `tracing::` nos módulos de IA (`ai.rs`, `providers.rs`,
    `freellmapi.rs`, `commands/ai.rs`).
  - `commands/ai.rs::failure` devolve apenas `IA: {ErrorCode:?}` sem propagar
    cabeçalhos, corpos HTTP ou mensagens do cofre.
  - **Reforço aplicado na 6.4:** além de `sqlx`, os alvos `reqwest`, `hyper` e
    `hyper_util` foram limitados a `Level::WARN` em `src-tauri/src/logging.rs`,
    evitando qualquer registro de metadados HTTP mesmo em compilações `debug`.

## 2. Provedores de IA, seleção de fontes e histórico já salvo

A nova suíte automatizada [`crates/author-core/tests/privacy.rs`](../../crates/author-core/tests/privacy.rs)
usa dois projetos separados (**Projeto Alfa** e **Projeto Beta**) com marcadores
fictícios distintos (`MARCADOR-ALFA-INCLUIDO-1101`, `MARCADOR-ALFA-EXCLUIDO-2202`,
`MARCADOR-BETA-ISOLADO-3303`) e uma chave fictícia (`sk-enredo-ficticia-64-99887766`):

| Cenário testado                                                                           | Resultado                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IA desativada (`enabled = false` ou `last_test = None`)                                   | Recusado com `AiDisabled`; **0** chamadas ao provedor                                                                                                                       |
| Fonte desmarcada (`excluded`) em `FreeLlmApi`, `OpenAi`, `Anthropic`, `Gemini` e `Ollama` | Marcador desmarcado ausente em 100% dos envios; `review_id` antigo recusado (`AiReviewChanged`)                                                                             |
| Isolamento entre dois projetos (`Projeto Alfa` vs `Projeto Beta`)                         | Zero marcadores do Projeto Beta em revisões, envios ou backups do Projeto Alfa; `review_id` e `conversation_id` do Alfa recusados no Beta                                   |
| Chaves em bancos e backups                                                                | Chave armazenada apenas no Cofre de Credenciais do Windows (`keyring`); **0** ocorrências em `app.db`, `project.db` e em todas as entradas do `.enredo`                     |
| Contratos HTTP de cada provedor (`providers::tests` + `freellmapi::tests`)                | `no_proxy()`, `redirect(Policy::none())`, chave apenas no cabeçalho próprio (`Authorization`, `x-api-key`, `x-goog-api-key`, nenhuma no Ollama), `"store": false` na OpenAI |

### Avaliação separada do histórico já salvo

1. **Comportamento padrão (`previous_turn_id = None`):** na interface
   ([`src/modules/search/WritingPanel.tsx`](../../src/modules/search/WritingPanel.tsx)),
   `includePrevious` inicia sempre como `false`. Ao continuar uma conversa
   desmarcando uma fonte usada no Turno 1, o campo `"histórico"` vai como `null`
   e o marcador da fonte desmarcada não reaparece no envio.
2. **Opt-in explícito (`previous_turn_id = Some(last.id)`):** quando o autor
   marca explicitamente a opção de incluir o turno anterior, o núcleo envia em
   `"histórico"` apenas `{ "pedido", "resposta" }` do último turno — **nunca**
   `turn.sources`. Ainda assim, se a _resposta_ do Turno 1 tiver repetido um
   trecho de uma fonte desmarcada no Turno 2, esse texto da resposta anterior
   fará parte do campo `"histórico"`. Para evitar qualquer resquício de turnos
   anteriores, o autor pode manter a opção desmarcada (padrão), iniciar **Nova
   conversa** ou excluir a conversa (`ai_delete_conversation`).
3. **Persistência em backup:** o histórico salvo fica em `project.db` (isolado
   por projeto) e acompanha o backup `.enredo` daquele projeto; chaves de API
   nunca entram no backup.

## 3. Dependências e licenças

- **`pnpm audit --prod`:** **0** vulnerabilidades conhecidas nas dependências
  empacotadas no aplicativo.
- **`pnpm audit` (inclui `devDependencies`):** 18 avisos (4 high, 13 moderate,
  1 low), todos restritos a dependências transitivas do runner E2E
  `@wdio/*` / `webdriverio` (`serialize-javascript`, `extract-zip`, `basic-ftp`,
  `glob`, `minimatch`, `css-what`), que não entram em `dist/` nem no binário
  distribuído.
- **Crates Rust (`cargo metadata`):** 553 crates inspecionados; **0** licenças
  ausentes ou copyleft restritivas (`r-efi` é tri-licenciado
  `MIT OR Apache-2.0 OR LGPL-2.1-or-later`).
- **Licenças empacotadas (`src-tauri/tauri.conf.json`):** todos os 5 arquivos
  (`LiberationMono.txt`, `Literata.txt`, `IBMPlexSans.txt`,
  `ab_glyph_rasterizer.txt`, `pdfjs-dist.txt`) verificados presentes e íntegros.

## 4. Verificações executadas

- `cargo fmt --check`: aprovado.
- `cargo clippy --workspace --all-targets -- -D warnings`: aprovado (0 avisos).
- `cargo test --workspace`: **389 testes aprovados**, 0 falhas (6 benchmarks
  `performance` ignorados em modo debug).
- `pnpm bindings:check`: aprovado.

## 5. Pendência manual no Windows

- Repetir o percurso com um provedor real configurado (ou proxy de inspeção
  local descartável) usando apenas a obra fictícia, confirmar a remoção da chave
  no Gerenciador de Credenciais do Windows após clicar em _Esquecer chave_ e
  conferir o arquivo de log gerado na pasta de logs.
