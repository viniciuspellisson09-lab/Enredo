# Enredo · Relatório da Etapa 6.7 (Candidata à versão 1.0.0 para Windows)

**Versão:** `1.0.0` · **Commit congelado:** `099629558a13eac4fe3ed6a046b2ef1febc74da7` · **Data:** 14 de dezembro de 2026

## 1. Ambiente de compilação e validação

| Componente       | Versão / Valor                                    |
| ---------------- | ------------------------------------------------- |
| Sistema          | Microsoft Windows NT `10.0.26300.0` (Windows x64) |
| WebView2 Runtime | `158.0.4370.61`                                   |
| Rust (`rustc`)   | `1.100.1 (20ddd0171 2026-11-25)`                  |
| Node.js          | `v24.19.0`                                        |
| pnpm             | `10.28.0`                                         |
| Perfil estável   | `com.enredo.desktop`                              |

## 2. Artefatos gerados e hashes SHA-256 (`dist-release/`)

| Artefato                       | Tamanho (bytes) |   Tamanho | SHA-256                                                            |
| ------------------------------ | --------------: | --------: | ------------------------------------------------------------------ |
| `Enredo_1.0.0_x64-setup.exe`   |     `8.201.516` |  7,82 MiB | `6b9d729a97b90e870d37e95f8fd6994ff9301b4cb88a0792c0add5d97c5a2571` |
| `Enredo_1.0.0_x64-windows.zip` |     `7.864.967` |  7,50 MiB | `0a3108ae387e7826bfab34f76f4a068e676d7d6872130a11891f4e146497ce9d` |
| `enredo.exe` (release / ZIP)   |    `15.198.720` | 14,49 MiB | `1f9608ef9fb1bef228edbe2949aa900d858e3ee9673ca0653c79de4b04c4c8f9` |
| `enredo.exe` (instalado NSIS)  |    `15.198.720` | 14,49 MiB | `38697b269effd081e7c0dd9fca927abd0e71dbb059fbd6bb9d7e99d32d95a516` |

- **Assinatura Authenticode:** `NotSigned` (build local sem certificado Code
  Signing comercial).

## 3. Regressão, licenças e validação descartável no commit congelado

| Verificação                                                          | Resultado                                                                                                            |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check`                                                  | Aprovado (0 arquivos fora do padrão)                                                                                 |
| `pnpm lint` (`eslint . --max-warnings 0`)                            | Aprovado (0 erros, 0 avisos)                                                                                         |
| `pnpm typecheck` (`tsc -b`)                                          | Aprovado                                                                                                             |
| `pnpm audit --prod`                                                  | Aprovado (**0** vulnerabilidades em produção)                                                                        |
| `cargo fmt --check`                                                  | Aprovado                                                                                                             |
| `cargo clippy --workspace --all-targets -- -D warnings`              | Aprovado (0 avisos)                                                                                                  |
| `cargo test --workspace`                                             | Aprovado (**389 testes**, 0 falhas; 6 benchmarks `performance` em modo release)                                      |
| `pnpm bindings:check`                                                | Aprovado                                                                                                             |
| Licenças empacotadas (`src-tauri/tauri.conf.json` + ZIP `licencas/`) | Aprovado (5 arquivos de licença íntegros + 553 crates Rust permissivos)                                              |
| `scripts/testar-instalacao-windows.ps1` (ambiente descartável 6/6)   | Aprovado (hashes, ZIP, NSIS, reinstalação, interrupção/recuperação e desinstalação limpa preservando 100% dos dados) |

## 4. Classificação de falhas e pendências

- **Bloqueadores (Severidade Crítica / Alta):** **0**.
  - Nenhuma perda de texto, corrupção de dados, vazamento entre projetos, envio
    sem consentimento, falha de recuperação ou percurso essencial inacessível.
- **Pendências manuais / distribuição pública (Severidade Baixa / Não bloqueadoras para uso local):**
  1. **Assinatura digital Authenticode (Code Signing):** ausente neste build
     local (`NotSigned`), gerando aviso do Windows SmartScreen. Alternativa
     testada: conferência do hash em `SHA256SUMS.txt` antes da instalação.
  2. **Leitura manual com NVDA ou Narrador do Windows:** acessibilidade
     estrutural, contraste AA, teclado, WAI-ARIA Tabs e zoom nativo até 200%
     foram corrigidos e validados, restando a sessão auditiva manual com leitor
     de tela.
  3. **Máquina limpa sem WebView2 pré-instalado:** o NSIS traz
     `embedBootstrapper`, porém o equipamento de teste já possui WebView2
     `158.0.4370.61`.
  4. **Comparação ao vivo com Gemini Flash Lite via FreeLLMAPI Desktop:** os
     contratos HTTP e a privacidade de todos os 5 provedores foram validados
     por testes automatizados; o teste contra o serviço externo real permanece
     como verificação manual opcional usando apenas a obra fictícia.

## 5. Procedimento de recuperação

1. **Antes de qualquer atualização:** gerar backup manual `.enredo` de cada
   obra ativa (pasta padrão `Documentos\Enredo\Backups\`).
2. **Atualização interrompida:** reexecutar `Enredo_1.0.0_x64-setup.exe` ou
   reextrair o ZIP. Os dados ficam fora da pasta do programa
   (`%APPDATA%\com.enredo.desktop` e `%LOCALAPPDATA%\com.enredo.desktop\library`).
3. **Retorno seguro à versão anterior (rollback):** nunca abrir um banco já
   migrado diretamente com versão mais antiga; definir `ENREDO_DATA_DIR` para
   uma pasta separada e importar o backup `.enredo` criado antes da
   atualização.
4. **Documentação completa:** [`docs/ATUALIZACAO_E_RETORNO.md`](ATUALIZACAO_E_RETORNO.md)
   e [`docs/GUIA_DO_ESCRITOR.md`](GUIA_DO_ESCRITOR.md).

## 6. Decisão explícita de lançamento

**Decisão: LIBERAR o Enredo `1.0.0` para Windows x64 (distribuição local / direta com conferência `SHA256SUMS.txt`).**

Todos os critérios bloqueadores do plano da Fase 6 foram atendidos com zero
falhas no commit congelado `0996295`. Caso haja distribuição pública ampla para
terceiros no futuro, recomenda-se assinar os artefatos com certificado
Authenticode (Code Signing) e concluir as verificações manuais opcionais
listadas na Seção 4.
