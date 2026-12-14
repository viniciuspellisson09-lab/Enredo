# Enredo · Guia do escritor (Windows)

O **Enredo** é um ambiente local para escrever, organizar e publicar livros no
Windows. Suas obras ficam no seu computador, funcionam **100% sem internet** e
**nenhum passo exige chave de IA** para escrever, planejar, fazer backup ou
publicar.

> **Obra fictícia usada nos exemplos deste guia:** ao longo dos passos abaixo,
> usamos a obra de exemplo **O Farol do Sul** (livro _A Carta do Farol_,
> personagens _Clara_ e _Mateus_, local _Cais do Farol_) para ilustrar cada
> percurso do início ao fim.

---

## 1. Primeiro uso

1. **Instale ou extraia o Enredo:**
   - **Instalador (`.exe`):** execute `Enredo_<versao>_x64-setup.exe`. A
     instalação é feita na sua conta de usuário (`%LOCALAPPDATA%\Enredo\`), sem
     exigir senha de administrador, e instala o Microsoft Edge WebView2
     automaticamente se necessário.
   - **Pacote ZIP (`.zip`):** extraia a pasta completa e abra `enredo.exe`
     (requer WebView2 já instalado, padrão no Windows 11 e na maioria dos
     Windows 10).
   - Para conferir o hash `SHA-256` antes de instalar, veja
     [Instalação, atualização manual e retorno seguro](ATUALIZACAO_E_RETORNO.md).
2. **Escolha tema e leitura confortável:** em **Configurações**, alterne entre
   o tema claro e o tema escuro. Para ajustar a escala da interface a qualquer
   momento, use os atalhos nativos `Ctrl` + `+`, `Ctrl` + `-` e `Ctrl` + `0`
   (o layout foi validado até **200%**).
3. **Navegação por teclado:** toda a interface pode ser percorrida com `Tab`,
   `Shift` + `Tab`, setas nas abas e `Enter` / `Espaço` nos controles.

---

## 2. Onde ficam os dados e como migrar de uma prévia

O perfil estável usa o identificador `com.enredo.desktop`:

| Conteúdo                   | Pasta padrão no Windows                      |
| -------------------------- | -------------------------------------------- |
| Preferências e catálogo    | `%APPDATA%\com.enredo.desktop\app.db`        |
| Obras (bancos e anexos)    | `%LOCALAPPDATA%\com.enredo.desktop\library\` |
| Logs de diagnóstico        | `%LOCALAPPDATA%\com.enredo.desktop\logs\`    |
| Backups padrão (`.enredo`) | `Documentos\Enredo\Backups\`                 |

### Trazer uma obra de uma prévia anterior (0.4.7 – 0.5.7)

As prévias usam perfis separados (`preview47`..`preview57`), portanto instalar o
Enredo estável não apaga nem altera nada nelas:

1. Abra a prévia e crie um **backup manual** (`.enredo`) da obra.
2. Feche a prévia e abra o **Enredo** estável.
3. Na **Biblioteca**, clique em **Importar backup**, escolha o `.enredo` e
   confirme a restauração.
4. Confira textos, ordem, fichas e anexos. A cópia original na prévia continua
   intacta.

Para detalhes sobre atualização manual e retorno seguro à versão anterior, veja
[Atualização e retorno seguro](ATUALIZACAO_E_RETORNO.md).

---

## 3. Da página em branco ao backup (Escrita e versões)

### Criar a obra e estruturar o manuscrito

1. Na **Biblioteca**, clique em **Novo projeto** e informe o nome (exemplo:
   _O Farol do Sul_).
2. Na seção **Manuscrito**, crie um livro (exemplo: _A Carta do Farol_) e
   organize a estrutura em **Partes**, **Capítulos** e **Cenas** (exemplo:
   _Parte I_ → _Capítulo 1 · A carta do farol_ → cenas _Manhã de maresia_ e
   _O sino ao longe_).
3. Clique em uma cena ou capítulo sem cenas para abrir o editor.

### Escrever, formatar e salvar

- O editor aceita acentuação completa, corretor ortográfico do Windows em
  português e formatação estruturada (negrito, itálico, sublinhado, títulos,
  citações e listas).
- **Salvamento automático:** ao pausar a digitação, o Enredo salva
  automaticamente e só exibe **Salvo** após a confirmação do banco local. Ele
  também salva antes de trocar de cena e ao fechar a janela.

### Histórico de versões e lixeira

- **Versões automáticas:** criadas no primeiro salvamento, a cada intervalo
  com alterações e ao fechar um texto ou projeto (com poda automática: todas as
  versões das últimas 24 h, por hora por 7 dias, por dia por 90 dias).
- **Versões manuais:** dê um nome à versão (por exemplo, _Antes de cortar o
  diálogo do cais_). Versões manuais nunca são podadas.
- **Restaurar uma versão:** ao restaurar, o Enredo guarda automaticamente uma
  cópia do texto atual antes de aplicar a versão antiga — você sempre pode
  desfazer pelo próprio histórico.
- **Lixeira:** cenas, fichas, notas e arquivos excluídos vão primeiro para a
  **Lixeira** do projeto e podem ser restaurados até que você escolha apagar em
  definitivo.

### Fazer backup e restaurar em outro perfil

1. No projeto (ou na **Biblioteca**), gere um **backup manual** (`.enredo`). O
   arquivo contém o banco `project.db`, todos os anexos em `assets/` e um
   `manifest.json` com tamanhos e hashes `SHA-256`.
2. Para testar a restauração sem mexer na obra ativa, use **Importar backup** na
   **Biblioteca** (o Enredo importa sempre como uma **nova cópia**, preservando
   a obra existente) ou abra o Enredo em um perfil separado com a variável de
   ambiente `ENREDO_DATA_DIR`.

---

## 4. Do planejamento à revisão (Fichas, cronologia e pesquisa)

Use as seções da barra lateral do projeto para manter a consistência da obra:

- **Personagens e Mundo:** crie fichas com campos estruturados e imagens de
  referência (exemplo: _Clara_, _Mateus_ e o local _Cais do Farol_).
- **Mapa de relações:** conecte personagens e elementos com papéis e notas de
  relação.
- **Cânone:** classifique fichas ou campos individuais como **Canônico**,
  **A classificar**, **Provisório**, **Proposta** ou **Substituído**.
- **Cronologia:** cadastre acontecimentos, ligue-os às cenas e abra a cena
  diretamente pela linha do tempo. Use a **Verificação local da cronologia**
  (100% offline) para conferir datas e ordem temporal.
- **Enredo:** organize fios narrativos, arcos, quadros e cartões de cena.
- **Notas e Arquivos:** guarde anotações com tags, links externos (`http://` ou
  `https://`, abertos somente após confirmação) e arquivos de referência no
  acervo do projeto.
- **Buscar:** pesquisa local rápida em manuscrito, personagens, mundo,
  cronologia, notas e arquivos.

---

## 5. Assistente de escrita (IA opcional)

> **Totalmente opcional:** você pode escrever, revisar, fazer backups e publicar
> sem nunca configurar uma chave de IA e sem acesso à internet.

Se quiser usar assistência à escrita:

1. **Ativar em Configurações → Inteligência artificial:**
   - Escolha um provedor: **OpenAI**, **Anthropic**, **Gemini**, **Ollama**
     (modelos locais na sua máquina, sem enviar texto à nuvem) ou **FreeLLMAPI
     Desktop**.
   - Salve a chave (armazenada apenas no **Cofre de Credenciais do Windows**,
     nunca em bancos de dados, logs ou backups `.enredo`).
   - Execute o **Teste de conexão** e ative a IA.
2. **Revisar fontes antes de cada envio:**
   - No **Assistente de escrita**, clique em **Reunir fontes**.
   - Desmarque qualquer cena, ficha ou nota que não queira compartilhar. Por
     padrão, itens marcados como _Substituído_ ficam de fora, e itens
     _Provisórios_ / _Propostas_ só entram se você marcar a opção.
   - O botão **Conferir fontes do pedido** mostra exatamente o que será enviado.
     Se o texto ou a lista mudar depois da revisão, o Enredo exige nova
     conferência antes de enviar.
3. **Escolher o modo e manter o controle:**
   - Modos disponíveis: _Guardião de continuidade_, _Analisar trecho_, _Analista
     narrativo_, _Consultor de personagens_, _Planejador_, _Pesquisador_,
     _Revisar seleção_ e _Sugerir texto_.
   - Você pode **cancelar** uma análise em andamento a qualquer momento.
   - **Nenhuma alteração é feita sozinha no manuscrito:** sugestões de revisão ou
     atualização de cânone só são aplicadas se você aceitar explicitamente.
4. **Histórico salvo e isolamento entre projetos:**
   - As conversas ficam salvas apenas no projeto atual (nunca vazam ao trocar de
     projeto) e podem ser excluídas a qualquer momento.
   - Por padrão, novas perguntas **não** reenviam o turno anterior. Só se você
     marcar explicitamente _Enviar também o último pedido e a resposta acima_ o
     texto do último pedido e da última resposta vai no envio (sem os anexos
     anteriores).
   - Se o provedor ficar indisponível ou sem rede, o Enredo exibe uma mensagem
     clara sem travar a escrita local.

---

## 6. Do manuscrito ao editor (Publicação)

No livro aberto, clique em **Publicar** (**Publicar livro**) para exportar o
livro inteiro ou um **intervalo** selecionado de partes, capítulos ou cenas:

| Formato  | Para que serve                                    | Pontos importantes                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TXT**  | Texto puro para revisão rápida ou conferência     | Preserva a ordem e os títulos sem formatação visual complexa.                                                                                                                                                                            |
| **PDF**  | Leitura final, prova e impressão                  | Prévia embutida no Enredo; permite exportar o miolo e a **capa separada** (frente, lombada e contracapa).                                                                                                                                |
| **EPUB** | Leitores digitais (Kindle, Kobo, celulares)       | Permite escolher o **Idioma do livro**, incluir a frente da capa com **Descrição da imagem** (texto alternativo obrigatório quando a capa está ativa) e testar o sumário na prévia.                                                      |
| **DOCX** | Revisão e edição no Word ou no LibreOffice Writer | Corpo de texto, citações e listas editáveis, margens fixas e numeração opcional no rodapé. **Sumário:** após alterar títulos no editor, selecione o sumário no Word e pressione `F9`, ou use **Atualizar índice** no LibreOffice Writer. |

---

## 7. Formatos suportados e limites técnicos

### Acervo de arquivos (seção Arquivos)

- **Imagens** (abertas dentro do Enredo): `.png`, `.jpg` / `.jpeg`, `.webp`
  (máximo de **20.000 px** por lado).
- **Documentos** (abertos no programa padrão do Windows após confirmação):
  `.pdf`, `.txt`, `.md`, `.docx`, `.odt`.
- **Áudio** (reproduzido dentro do Enredo): `.mp3`, `.ogg`, `.wav`, `.m4a`.
- **Limites de importação:** até **50 MB** por arquivo e até **100 arquivos**
  por operação de importação. Arquivos executáveis nunca são aceitos.

### Backups `.enredo`

- Verificados por tamanho e `SHA-256` antes da restauração.
- Limites de segurança na importação: até **10.000 entradas**, **1 MB** para
  `manifest.json`, **4 GB** por arquivo individual e **8 GB** no total.

### Contexto da IA (quando ativada)

- Orçamento configurável de **256 a 3.072** unidades por revisão de fontes;
  até **200** itens excluídos manualmente por pedido.

### Metas de desempenho do núcleo

- Abrir 5.000 palavras em até **300 ms**, salvar em até **100 ms** e gerar
  backup de 500.000 palavras em até **10 s**.

---

## 8. Solução de problemas

- **Aviso do Windows SmartScreen ao abrir o instalador:** em versões sem
  assinatura Authenticode comercial, o Windows pode exibir _O Windows protegeu
  o computador_. Confirme primeiro o hash em `SHA256SUMS.txt` e clique em
  **Mais informações → Executar assim mesmo**.
- **Fechamento inesperado / falta de energia:** ao reabrir o projeto, o Enredo
  avisa que a sessão anterior não foi encerrada normalmente e lista os textos
  com o último horário salvo. Confira suas cenas e gere um backup se quiser.
- **Conflito de revisão ao salvar:** o Enredo nunca sobrescreve seu texto em
  silêncio — ele mantém o conteúdo na tela e permite escolher a versão ou
  copiar o texto.
- **Disco cheio ou pasta de destino somente leitura:** o backup e a exportação
  gravam em arquivo temporário antes de substituir o destino; em caso de erro,
  o arquivo anterior permanece íntegro. Escolha outra pasta com espaço livre e
  tente novamente.
- **Atualização interrompida ou volta à versão anterior:** reexecute o
  instalador (seus dados não ficam na pasta do programa). Para voltar a uma
  versão anterior, **nunca** abra um banco já migrado na versão antiga — use
  um perfil separado com `ENREDO_DATA_DIR` e restaure o backup `.enredo` feito
  antes da atualização (veja [Atualização e retorno seguro](ATUALIZACAO_E_RETORNO.md)).
- **Provedor de IA indisponível ou erro de autenticação:** confira a chave em
  **Configurações → Inteligência artificial** ou clique em **Esquecer chave**
  para removê-la do Cofre de Credenciais do Windows. A escrita local continua
  funcionando normalmente.
- **Precisa enviar diagnóstico:** em **Configurações**, abra a pasta de logs
  (`%LOCALAPPDATA%\com.enredo.desktop\logs\`). Os logs rotativos nunca gravam
  texto de manuscrito nem chaves de API.
