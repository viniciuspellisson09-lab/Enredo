# Enredo · Relatório da Etapa 6.5 (Instalação e atualização)

**Base 0.5.7 · Windows x64 · 14 de dezembro de 2026**

A etapa **6.5 · Instalação e atualização** padronizou o empacotamento para
Windows x64 (instalador NSIS + pacote ZIP + `SHA256SUMS.txt`), conferiu o
WebView2 e o estado de assinatura Authenticode, documentou o fluxo de perfil
estável, importação de prévias, atualização manual e retorno seguro, e validou
o ciclo completo em ambiente descartável.

## 1. Perfil estável e coexistência com prévias

- **Identificador estável:** `com.enredo.desktop` ([`src-tauri/tauri.conf.json`](../../src-tauri/tauri.conf.json)),
  instalado por usuário (`installMode: currentUser`, `PortugueseBR`).
- **Pastas padrão no Windows** ([`src-tauri/src/paths.rs`](../../src-tauri/src/paths.rs)):
  - Programa instalado (NSIS): `%LOCALAPPDATA%\Enredo\`
  - Preferências e catálogo (`app.db`): `%APPDATA%\com.enredo.desktop\`
  - Obras (`library`): `%LOCALAPPDATA%\com.enredo.desktop\library\`
  - Logs rotativos: `%LOCALAPPDATA%\com.enredo.desktop\logs\`
  - Backups padrão (`.enredo`): `%USERPROFILE%\Documents\Enredo\Backups\`
- **Isolamento de prévias:** as prévias (`preview47`..`preview57`) mantêm
  identificadores próprios (`com.enredo.desktop.preview*`). O fluxo de migração
  para o perfil estável usa backup manual `.enredo` e importação na Biblioteca,
  preservando intacta a obra original na prévia.
- **Isolamento para testes e retorno seguro:** a variável de ambiente
  `ENREDO_DATA_DIR` redireciona `app.db`, `library/`, `logs/` e `Backups/` para
  uma pasta dedicada, evitando misturar perfis ou abrir bancos já migrados com
  versões anteriores.

## 2. Empacotamento Windows x64, hashes e assinatura

O script [`scripts/empacotar-windows.ps1`](../../scripts/empacotar-windows.ps1)
gera em `dist-release/` (ignorado no Git):

| Artefato                       | Tamanho (bytes) |   Tamanho | SHA-256                                                            |
| ------------------------------ | --------------: | --------: | ------------------------------------------------------------------ |
| `Enredo_0.5.7_x64-setup.exe`   |     `8.201.709` |  7,82 MiB | `5355527d2a76219aee5b363ff64005309fdc3a887105ef710c18dd25e6c04b69` |
| `Enredo_0.5.7_x64-windows.zip` |     `7.868.281` |  7,50 MiB | `a79f30d04a9a82a6b087d77fff077a0ee89d9555c9d637250a30cab28db48290` |
| `enredo.exe` (release / ZIP)   |    `15.206.400` | 14,50 MiB | `d26b3ee24472add1b9190f0cf5d42a68ca457fa50910fa5f2ebdb48759f2be7a` |
| `enredo.exe` (instalado NSIS)  |    `15.206.400` | 14,50 MiB | `51e8b9c3a7aaf8939cfa0e3667dacf2aa280b89b08391270ea7d49eb2de2d5e2` |

- **Observação técnica sobre o hash de `enredo.exe` no NSIS:** o binário
  instalado pelo NSIS tem exatamente o mesmo tamanho (`15.206.400` bytes) e
  difere por apenas **3 bytes** do `enredo.exe` do ZIP — o marcador de tipo de
  bundle (`nsis`) gravado temporariamente pelo `tauri-bundler` antes de chamar
  o `makensis`.
- **WebView2 Runtime na máquina de validação:** versão `158.0.4370.61`
  detectada no Registro; o instalador NSIS traz `embedBootstrapper` embutido
  para instalar o WebView2 automaticamente em máquinas sem o runtime.
- **Assinatura Authenticode:** `NotSigned` neste build local (sem certificado
  de assinatura digital configurado). O script suporta `-RequireSignature` para
  exigir assinatura válida quando um certificado for configurado; até lá, o
  Windows SmartScreen exibirá aviso de editor desconhecido, documentado no guia.

## 3. Validação em ambiente descartável

O script [`scripts/testar-instalacao-windows.ps1`](../../scripts/testar-instalacao-windows.ps1)
executou os 6 passos em pasta temporária descartável (`%TEMP%\opencode\enredo-stage-6-5-*`)
com dados isolados em `ENREDO_DATA_DIR`:

1. **Conferência de `SHA256SUMS.txt`:** todos os 3 hashes conferidos com
   sucesso.
2. **Pacote ZIP:** extraído com `enredo.exe` (hash idêntico bit a bit ao
   `SHA256SUMS.txt`), `LEIA-ME.txt` e os 5 arquivos de `licencas/`; abriu e
   gravou `app.db` no perfil isolado.
3. **Instalação silenciosa NSIS (`/S /D=<pasta>`):** instalou `enredo.exe` e
   `uninstall.exe`, abriu sem erro e gravou `app.db`.
4. **Atualização / reinstalação sobre a mesma pasta:** preservou `app.db` e
   reabriu normalmente.
5. **Simulação de atualização interrompida (binário ausente) e recuperação:**
   após remover `enredo.exe` da pasta instalada, a reexecução do instalador
   restaurou o binário, preservou 100% dos dados em `ENREDO_DATA_DIR` e reabriu
   normalmente.
6. **Desinstalação limpa (`/S`):** removeu `enredo.exe` e `uninstall.exe` e
   preservou 100% dos dados do escritor em `ENREDO_DATA_DIR`.

## 4. Documentação entregue

- Guia de instalação, importação de prévias, conferência de hashes/assinatura,
  atualização manual e retorno seguro em
  [`docs/ATUALIZACAO_E_RETORNO.md`](../ATUALIZACAO_E_RETORNO.md).
- Automação reproduzível em [`scripts/empacotar-windows.ps1`](../../scripts/empacotar-windows.ps1)
  e [`scripts/testar-instalacao-windows.ps1`](../../scripts/testar-instalacao-windows.ps1).

## 5. Pendência para distribuição pública

- **Assinatura digital Authenticode:** opcional para uso local, mas recomendada
  antes de distribuição pública para eliminar o aviso do SmartScreen.
- **Teste em máquina limpa sem WebView2:** o bootstrapper está embutido no NSIS
  (`embedBootstrapper`), porém esta máquina já possui o WebView2
  `158.0.4370.61`.
