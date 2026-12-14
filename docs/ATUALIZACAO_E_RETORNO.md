# Enredo · Instalação, atualização manual e retorno seguro (Windows)

## 1. Perfil estável e onde ficam os seus dados

O Enredo usa o identificador estável `com.enredo.desktop` no Windows, instalado
no perfil do usuário atual (sem exigir privilégios de administrador):

| Item                       | Caminho padrão no Windows                    |
| -------------------------- | -------------------------------------------- |
| Programa instalado (NSIS)  | `%LOCALAPPDATA%\Enredo\`                     |
| Preferências e catálogo    | `%APPDATA%\com.enredo.desktop\app.db`        |
| Obras (bancos e anexos)    | `%LOCALAPPDATA%\com.enredo.desktop\library\` |
| Logs de diagnóstico        | `%LOCALAPPDATA%\com.enredo.desktop\logs\`    |
| Backups padrão (`.enredo`) | `%USERPROFILE%\Documents\Enredo\Backups\`    |

A desinstalação remove apenas o programa em `%LOCALAPPDATA%\Enredo\`; suas
obras, preferências e backups nunca são apagados.

## 2. Importar obras de uma prévia anterior (0.4.7 – 0.5.7)

Cada prévia usa um perfil próprio (`com.enredo.desktop.preview47`,
`preview51`, `preview54`, `preview55`, `preview57`), portanto instalar o Enredo
estável não sobrescreve nem altera os dados de nenhuma prévia.

Para trazer uma obra de uma prévia para o perfil estável:

1. Abra a prévia e gere um **backup manual** (`.enredo`) de cada obra desejada.
2. Feche a prévia e abra o **Enredo** estável.
3. Na **Biblioteca**, clique em **Importar backup**, selecione o arquivo
   `.enredo` gerado e confirme a restauração.
4. Confira textos, ordem, fichas e anexos. A cópia original na prévia permanece
   intacta.

## 3. Conferir origem, integridade e assinatura antes de instalar

Cada lançamento acompanha o arquivo `SHA256SUMS.txt`. Antes de executar o
instalador ou extrair o ZIP, confira o hash no PowerShell:

```powershell
Get-FileHash .\Enredo_<versao>_x64-setup.exe -Algorithm SHA256
Get-FileHash .\Enredo_<versao>_x64-windows.zip -Algorithm SHA256
```

Compare o resultado com a linha correspondente em `SHA256SUMS.txt`. Quando o
lançamento for assinado com certificado Authenticode, verifique também:

```powershell
Get-AuthenticodeSignature .\Enredo_<versao>_x64-setup.exe
```

Em builds locais sem assinatura digital, `Status` aparecerá como `NotSigned` e
o Windows SmartScreen exibirá aviso de editor desconhecido.

## 4. Requisito do WebView2

- **Instalador NSIS (`.exe`):** traz o bootstrapper oficial do Microsoft Edge
  WebView2 embutido (`embedBootstrapper`) e instala o runtime automaticamente se
  ele não estiver presente no Windows.
- **Pacote ZIP (`.zip`):** requer que o Microsoft Edge WebView2 Runtime já
  esteja instalado (padrão no Windows 11 e na maioria dos Windows 10).

## 5. Atualização manual

1. **Faça backup antes:** gere um backup manual `.enredo` de cada obra ativa
   (e guarde uma cópia fora da máquina, se desejar).
2. **Feche o Enredo** completamente.
3. **Instale a nova versão:**
   - Pelo instalador: execute `Enredo_<nova-versao>_x64-setup.exe` sobre a
     instalação existente.
   - Pelo ZIP: extraia o novo pacote para uma pasta limpa e abra `enredo.exe`.
4. **Reabra as obras:** se houver migração de esquema de banco, o Enredo cria
   automaticamente uma cópia de segurança do arquivo `.db` antes de migrar.

## 6. Se uma atualização for interrompida ou se precisar voltar à versão anterior

- **Atualização interrompida:** execute o instalador novamente (ou reextraia o
  ZIP). Os dados em `%APPDATA%` e `%LOCALAPPDATA%\com.enredo.desktop\library`
  não ficam dentro da pasta do programa.
- **Retorno seguro à versão anterior (rollback):**
  - **Nunca** abra um banco já migrado diretamente com uma versão mais antiga
    (o Enredo recusa abrir um banco com versão de esquema superior sem tocar no
    arquivo).
  - Para voltar à versão anterior, use um perfil separado definindo a variável
    de ambiente `ENREDO_DATA_DIR` (por exemplo, `C:\Enredo-Anterior`) e
    restaure o backup `.enredo` feito **antes** da atualização.
