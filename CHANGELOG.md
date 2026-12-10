# Changelog

Mudanças visíveis de cada versão. O formato segue o
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o
[Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- Aplicativo de desktop Enredo, com janela principal, navegação lateral e as telas Início e
  Configurações.
- Tema escuro (padrão) e tema claro. A escolha fica salva e é aplicada antes de a janela aparecer.
- Tela de Diagnóstico, com versões do aplicativo e do sistema, pasta de dados, estado e integridade
  do banco, e botão para abrir a pasta de logs.
- Banco de dados local do aplicativo (`app.db`), criado na primeira execução.
- Proteção dos dados: backup automático antes de atualizar a estrutura de um banco que já tem
  dados; bancos corrompidos ou criados por uma versão mais nova não são alterados e o problema é
  mostrado na tela.
- Logs diários em arquivo, guardados por 14 dias.
- Instância única: abrir o aplicativo de novo traz a janela existente para a frente.
- Configuração do instalador para Windows (NSIS, instalação por usuário, em português).

- Aviso claro quando a interface é aberta em um navegador comum, fora do aplicativo, explicando como
  abrir o Enredo.
- Biblioteca de projetos, agora a tela inicial: criar, abrir, editar informações, duplicar, arquivar
  e desarquivar. Cada projeto fica em uma pasta própria, com o seu banco de dados. O Diagnóstico
  mostra onde os projetos estão guardados.
- Tela do projeto, com nome, descrição, gênero e datas.
- Aviso quando a pasta de um projeto saiu do lugar. Nada é apagado, e o projeto reaparece quando a
  pasta volta.

- Livros dentro de cada projeto: criar, editar, mudar a ordem, arquivar e excluir.
- Estrutura de cada livro em partes, capítulos e cenas, com título e resumo. A ordem muda pelo
  menu de cada item, pelo teclado (Alt + setas) ou arrastando pela alça.
- Lixeira do projeto: o que é excluído vai para lá com tudo o que há dentro, pode ser desfeito na
  hora ou restaurado depois, e só é apagado de vez com confirmação.
- Verificação de estrutura na tela do projeto, que confere se capítulos e cenas estão no lugar
  certo sem alterar nada.

### Alterado

- A tela "Início" deu lugar à Biblioteca. A versão do aplicativo continua em Configurações,
  Diagnóstico.

### Observações

- Nenhuma versão foi lançada. O CI compila, testa e gera o instalador no Windows; a instalação em
  uma máquina real com Windows 10 ou 11 ainda não foi conferida.
