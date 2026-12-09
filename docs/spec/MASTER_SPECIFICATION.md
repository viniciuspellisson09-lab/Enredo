# AUTHOR STUDIO
## MASTER SPECIFICATION
### Product Requirements & Technical Architecture

**Versão:** 1.0  
**Status:** Especificação inicial  
**Plataforma-alvo:** Windows Desktop  
**Idioma inicial:** Português (Brasil)  
**Arquitetura:** Desktop local-first, modular e extensível  
**Nome de desenvolvimento:** AUTHOR STUDIO

---

# 1. VISÃO DO PRODUTO

## 1.1. Definição

AUTHOR STUDIO é uma aplicação desktop destinada à criação, organização, desenvolvimento, revisão e publicação de obras literárias.

O software deve funcionar como um ambiente integrado de produção literária, oferecendo ferramentas para escrita de manuscritos, construção de personagens, desenvolvimento de universos ficcionais, planejamento narrativo, gerenciamento de cronologias, assistência por inteligência artificial e publicação editorial.

O produto deve combinar características de:

- Editores profissionais de texto.
- Aplicativos de planejamento literário.
- Enciclopédias de universos ficcionais.
- Sistemas de gerenciamento de projetos criativos.
- Assistentes de inteligência artificial.
- Ferramentas de diagramação e publicação.

Não deve ser apenas um editor de texto com funcionalidades adicionais. Deve ser um ambiente de desenvolvimento literário integrado.

## 1.2. Objetivo principal

Permitir que um escritor desenvolva uma obra desde sua concepção inicial até sua publicação, mantendo informações, personagens, acontecimentos, documentos e decisões criativas organizados em um único ambiente.

## 1.3. Público-alvo

- Escritores independentes.
- Romancistas.
- Autores de fantasia e ficção científica.
- Roteiristas.
- Criadores de universos ficcionais.
- Autores de séries literárias.
- Pesquisadores e desenvolvedores de narrativas complexas.

## 1.4. Princípios fundamentais

1. **Local-first:** o aplicativo deve funcionar sem conexão com a internet para suas funções essenciais.
2. **Autonomia:** o usuário deve possuir controle sobre seus projetos e arquivos.
3. **Modularidade:** cada módulo deve ter responsabilidades independentes.
4. **Extensibilidade:** novas funcionalidades devem poder ser adicionadas sem reconstruções desnecessárias.
5. **Integridade:** informações literárias devem ser preservadas.
6. **IA assistiva:** a inteligência artificial deve auxiliar o escritor, nunca assumir sua autoria.
7. **Personalização:** o aplicativo deve acomodar diferentes processos criativos.
8. **Confiabilidade:** nenhuma funcionalidade deve ser considerada concluída sem testes.

---

# 2. ESCOPO FUNCIONAL

O sistema será dividido nos seguintes módulos:

1. Library & Projects.
2. Manuscript Editor.
3. Character Studio.
4. Worldbuilding Studio.
5. Relationship Manager.
6. Timeline Manager.
7. Plot & Storyboard.
8. Notes & Research.
9. Asset Manager.
10. AUTHOR AI.
11. Publishing Studio.
12. Settings & Data Management.

Todos os módulos devem compartilhar uma estrutura de dados consistente.

---

# 3. STACK TECNOLÓGICA

## 3.1. Aplicação desktop

**Tauri 2 + Rust**

Responsabilidades:
- Executar o aplicativo no Windows.
- Gerenciar operações de sistema.
- Acessar arquivos locais.
- Gerenciar permissões.
- Executar operações sensíveis.
- Coordenar serviços nativos.

## 3.2. Interface

**React + TypeScript**

Responsabilidades:
- Construção da interface.
- Gerenciamento de estado.
- Navegação.
- Componentes reutilizáveis.
- Interações do usuário.

## 3.3. Estilização

**Tailwind CSS + shadcn/ui**

Diretrizes:
- Componentes consistentes.
- Design system centralizado.
- Interface responsiva dentro da janela desktop.
- Suporte a temas.
- Hierarquia visual clara.

## 3.4. Editor de manuscritos

**Tiptap + ProseMirror**

Responsabilidades:
- Edição de documentos.
- Formatação.
- Estruturação de capítulos.
- Separação de cenas.
- Comentários e anotações.
- Persistência em formato estruturado.

O conteúdo interno dos documentos deve ser armazenado em JSON estruturado do Tiptap, acompanhado de metadados próprios.

Não utilizar HTML ou DOCX como formato canônico de armazenamento.

## 3.5. Banco de dados

**SQLite**

Responsabilidades:
- Armazenar informações estruturadas.
- Gerenciar relações.
- Armazenar metadados.
- Manter histórico.
- Registrar decisões canônicas.
- Armazenar configurações dos projetos.

A camada Rust deve controlar as operações de persistência.

A biblioteca de acesso ao banco poderá utilizar SQLx.

## 3.6. Inteligência artificial

Arquitetura independente de fornecedor, baseada em adaptadores.

Provedores previstos:
- Anthropic Claude.
- OpenAI.
- Google Gemini.
- Modelos locais em fase posterior.

## 3.7. Publicação

Ferramentas específicas para:
- PDF.
- EPUB.
- DOCX.

A implementação deve priorizar bibliotecas e ferramentas que permitam controle editorial e preservação da formatação.

Pandoc poderá ser avaliado como parte do pipeline, sem ser considerado a única solução obrigatória.

---

# 4. ARQUITETURA GERAL

A aplicação deve seguir uma arquitetura modular em camadas.

## 4.1. Camadas

### Presentation Layer
Interface React.

### Application Layer
Serviços responsáveis pelos casos de uso.

### Domain Layer
Entidades, regras de negócio e contratos.

### Infrastructure Layer
Banco de dados, armazenamento, arquivos e integrações externas.

### AI Layer
Gerenciamento de modelos, contexto e execução de tarefas inteligentes.

### Publishing Layer
Conversão, diagramação e exportação.

## 4.2. Comunicação

O frontend não deve acessar diretamente o banco SQLite.

As operações devem ocorrer por meio de comandos e serviços definidos na camada Rust.

A comunicação deve utilizar contratos tipados e validação de dados.

Nenhum módulo deve depender diretamente dos detalhes internos de outro módulo quando puder utilizar interfaces compartilhadas.

---

# 5. MÓDULO: LIBRARY & PROJECTS

## 5.1. Objetivo

Gerenciar todos os projetos literários do usuário.

## 5.2. Funcionalidades

- Criar projetos.
- Abrir projetos.
- Renomear projetos.
- Arquivar projetos.
- Excluir projetos mediante confirmação.
- Duplicar projetos.
- Criar novos livros.
- Definir gênero literário.
- Adicionar descrições.
- Definir imagens de capa.
- Registrar informações gerais.
- Visualizar progresso.

## 5.3. Estrutura de um projeto

Um projeto poderá conter:
- Um ou vários livros.
- Personagens compartilhados.
- Lugares.
- Organizações.
- Acontecimentos.
- Cronologias.
- Referências.
- Documentos auxiliares.
- Configurações próprias.

Um projeto deve ser independente de outros projetos.

Informações de um universo não devem ser misturadas automaticamente com informações de outro.

---

# 6. MÓDULO: MANUSCRIPT EDITOR

## 6.1. Objetivo

Oferecer um ambiente profissional de escrita.

## 6.2. Organização

Hierarquia:

Projeto → Livro → Parte → Capítulo → Cena → Documento.

Partes e cenas poderão ser opcionais.

## 6.3. Funcionalidades obrigatórias

- Editor de texto rico.
- Negrito, itálico e sublinhado.
- Cabeçalhos.
- Citações.
- Listas.
- Separadores de cena.
- Notas.
- Comentários.
- Contagem de palavras.
- Contagem de caracteres.
- Metas de escrita.
- Localizar e substituir.
- Reordenação de capítulos.
- Reordenação de cenas.
- Salvamento automático.
- Histórico de versões.
- Modo de concentração.

## 6.4. Persistência

O salvamento deve ser confiável.

Requisitos:
- Salvamento automático com debounce.
- Indicação visual de estado de salvamento.
- Recuperação de alterações após encerramento inesperado.
- Prevenção contra sobrescrita silenciosa.
- Registro de versões.
- Integridade dos documentos.

O sistema deve distinguir entre alterações ainda não persistidas e alterações já confirmadas no banco.

---

# 7. MÓDULO: CHARACTER STUDIO

## 7.1. Objetivo

Criar fichas completas de personagens literários, sem limitar a estrutura a sistemas de RPG.

## 7.2. Identidade

- Nome completo.
- Apelidos.
- Nome de nascimento.
- Idade.
- Data de nascimento.
- Local de nascimento.
- Nacionalidade.
- Ocupação.
- Posição social.
- Espécie ou classificação, quando aplicável.

## 7.3. Aparência

- Descrição geral.
- Altura.
- Características físicas.
- Rosto.
- Cabelo.
- Olhos.
- Vestimentas.
- Marcas distintivas.
- Imagens de referência.

Os campos físicos devem ser opcionais e personalizáveis.

## 7.4. Personalidade

- Temperamento.
- Virtudes.
- Defeitos.
- Hábitos.
- Gostos.
- Aversões.
- Comportamento social.
- Manias.
- Características comportamentais.

## 7.5. Psicologia

- Medos.
- Desejos.
- Necessidades.
- Motivações.
- Conflitos internos.
- Crenças.
- Valores.
- Contradições.
- Inseguranças.
- Mecanismos de defesa.

## 7.6. História

- Infância.
- Família.
- Formação.
- Experiências importantes.
- Acontecimentos marcantes.
- Passado.
- Segredos.
- Objetivos anteriores.

## 7.7. Narrativa

- Função narrativa.
- Importância na história.
- Arco de personagem.
- Estado inicial.
- Desenvolvimento.
- Estado final planejado.
- Participação por capítulo.
- Participação por cena.

## 7.8. Voz e comunicação

- Vocabulário.
- Formalidade.
- Ritmo de fala.
- Expressões recorrentes.
- Sotaque.
- Maneira de se comunicar.
- Características de diálogo.

## 7.9. Relações

Cada personagem poderá possuir relações com outros personagens.

Tipos iniciais:
- Familiar.
- Amizade.
- Romance.
- Rivalidade.
- Inimizade.
- Profissional.
- Mentoria.
- Aliança.
- Personalizada.

Cada relação poderá conter:
- Descrição.
- Histórico.
- Intensidade opcional.
- Estado atual.
- Acontecimentos relacionados.
- Evolução ao longo da história.

## 7.10. Personalização

O usuário poderá:
- Criar campos personalizados.
- Criar categorias próprias.
- Reordenar seções.
- Ocultar seções.
- Criar modelos de fichas.
- Duplicar fichas.

---

# 8. MÓDULO: WORLDBUILDING STUDIO

## 8.1. Objetivo

Construir e organizar universos ficcionais.

## 8.2. Tipos de entidades

- Lugares.
- Cidades.
- Países.
- Continentes.
- Planetas.
- Organizações.
- Facções.
- Culturas.
- Civilizações.
- Religiões fictícias.
- Espécies.
- Criaturas.
- Objetos.
- Artefatos.
- Tecnologias.
- Sistemas de poderes.
- Conceitos.
- Acontecimentos.

## 8.3. Fichas

Cada entidade deverá possuir:
- Identificador único.
- Nome.
- Descrição.
- Categoria.
- Imagens.
- Campos personalizados.
- Relações.
- Referências.
- Histórico de alterações.

O sistema deve permitir categorias personalizadas.

## 8.4. Relações

As entidades poderão se relacionar.

Exemplos:
- Personagem pertence a uma organização.
- Personagem nasceu em uma cidade.
- Objeto pertence a um personagem.
- Organização controla um território.
- Acontecimento modifica uma localidade.

---

# 9. MÓDULO: RELATIONSHIP MANAGER

## 9.1. Objetivo

Visualizar conexões entre entidades.

## 9.2. Funcionalidades

- Grafo de personagens.
- Grafo de organizações.
- Grafo geral do universo.
- Conexões direcionais e não direcionais.
- Tipos de relação.
- Descrições.
- Filtros.
- Pesquisa.
- Navegação entre entidades.

A visualização gráfica não deve substituir os registros estruturados do banco de dados.

As conexões devem ser persistidas como dados independentes.

---

# 10. MÓDULO: TIMELINE MANAGER

## 10.1. Objetivo

Organizar acontecimentos cronológicos.

## 10.2. Funcionalidades

- Criar acontecimentos.
- Definir datas.
- Criar calendários fictícios.
- Definir períodos.
- Associar personagens.
- Associar lugares.
- Associar capítulos.
- Definir duração.
- Criar acontecimentos simultâneos.
- Identificar conflitos cronológicos.

O sistema deve permitir cronologias com calendários próprios, sem assumir que todas as histórias utilizam o calendário gregoriano.

---

# 11. MÓDULO: PLOT & STORYBOARD

## 11.1. Objetivo

Planejar narrativas visualmente.

## 11.2. Funcionalidades

- Quadros de planejamento.
- Cartões de cenas.
- Arcos narrativos.
- Linhas narrativas.
- Atos.
- Episódios.
- Capítulos.
- Conflitos.
- Reviravoltas.
- Objetivos narrativos.
- Status de desenvolvimento.

Cada cartão poderá referenciar personagens, lugares, acontecimentos e capítulos existentes.

A interface deverá permitir movimentar cartões e reorganizar estruturas.

O sistema não deve impor uma estrutura narrativa única.

---

# 12. MÓDULO: NOTES & RESEARCH

## 12.1. Objetivo

Centralizar pesquisas e informações auxiliares.

## 12.2. Funcionalidades

- Anotações livres.
- Documentos de referência.
- Links externos.
- Imagens.
- Arquivos anexos.
- Categorias.
- Tags.
- Pesquisa textual.
- Associação a personagens e cenas.

O conteúdo de referência deve permanecer separado das informações canônicas.

---

# 13. MÓDULO: ASSET MANAGER

Gerenciar recursos visuais e arquivos.

Tipos:
- Fotografias.
- Ilustrações.
- Mapas.
- Capas.
- Documentos.
- Áudios.
- Referências visuais.

Funcionalidades:
- Importação.
- Visualização.
- Organização por pastas.
- Tags.
- Associação a entidades.
- Controle de duplicatas.
- Metadados.

O sistema deve evitar duplicação desnecessária de arquivos.

---

# 14. MÓDULO: AUTHOR AI

## 14.1. Objetivo

Oferecer assistência inteligente durante o desenvolvimento literário.

A IA deve trabalhar com os dados do projeto, respeitando a autoria e as decisões do escritor.

## 14.2. Provedores

- Anthropic Claude.
- OpenAI.
- Google Gemini.
- Modelos locais, futuramente.

## 14.3. Arquitetura

Implementar uma abstração AIProvider independente de fornecedor.

Cada provedor deve possuir:
- Adaptador próprio.
- Configuração.
- Autenticação.
- Seleção de modelos.
- Tratamento de erros.
- Controle de requisições.
- Suporte a respostas em streaming quando disponível.
- Estimativa de consumo quando disponível.

Não presumir compatibilidade idêntica entre as APIs.

## 14.4. Modos de operação

### Assistente de escrita
Sugestões de escrita, revisão e desenvolvimento.

### Analista narrativo
Análise de personagens, conflitos, diálogos e ritmo.

### Guardião de continuidade
Verificação de consistência entre informações.

### Pesquisador
Auxílio em pesquisas e referências.

### Consultor de personagens
Análise de motivações, comportamentos e desenvolvimento.

### Planejador
Ajuda na organização de capítulos, cenas e arcos.

## 14.5. Context Engine

Implementar um mecanismo de recuperação contextual.

Fluxo:
1. Receber a solicitação.
2. Identificar entidades relevantes.
3. Recuperar documentos relacionados.
4. Consultar informações canônicas.
5. Consultar informações provisórias quando autorizado.
6. Selecionar trechos relevantes.
7. Montar contexto.
8. Enviar ao provedor.
9. Apresentar a resposta com referências internas aos documentos utilizados.

Não enviar indiscriminadamente todo o projeto para cada requisição.

## 14.6. Sistema de cânone

Informações devem ser classificadas como:

- Canon: informação oficialmente estabelecida.
- Provisional: informação ainda em desenvolvimento.
- Proposal: sugestão ainda não aprovada.
- Deprecated: informação substituída ou descartada.
- Contradictory: informação que apresenta conflito não resolvido.

A IA nunca poderá alterar automaticamente uma informação canônica.

Toda alteração deverá ser apresentada como proposta e depender da aprovação do usuário.

## 14.7. Histórico e permissões

- Histórico de conversas.
- Seleção de documentos acessíveis.
- Seleção de provedor.
- Seleção de modelo.
- Controle de contexto.
- Aprovação de alterações.
- Controle de consumo quando disponível.

## 14.8. Privacidade

- Credenciais armazenadas com segurança.
- Nenhuma chave de API embutida no código.
- Nenhuma transmissão de conteúdo sem uma ação autorizada.
- Aviso sobre envio de dados a provedores externos.
- Possibilidade de desativar a IA completamente.

---

# 15. MÓDULO: PUBLISHING STUDIO

## 15.1. Objetivo

Transformar manuscritos em publicações.

## 15.2. Formatos

- PDF.
- EPUB.
- DOCX.
- TXT.

## 15.3. Diagramação

- Tamanho de página.
- Margens.
- Fontes.
- Espaçamento.
- Recuos.
- Alinhamento.
- Cabeçalhos.
- Rodapés.
- Numeração.
- Quebras de página.
- Estilos de capítulos.
- Sumário automático.

## 15.4. Recursos editoriais

- Folha de rosto.
- Página de créditos.
- Dedicatória.
- Epígrafe.
- Prefácio.
- Sumário.
- Agradecimentos.
- Biografia do autor.

## 15.5. Capas

Permitir:
- Importar capas.
- Definir dimensões.
- Criar layouts básicos.
- Visualizar capa e contracapa.
- Configurar lombada quando as especificações de impressão forem conhecidas.

## 15.6. Pré-visualização

O usuário deve conseguir visualizar o resultado antes da exportação.

A exportação deverá informar problemas como imagens ausentes, capítulos vazios ou elementos não suportados.

---

# 16. MÓDULO: SETTINGS & DATA MANAGEMENT

Funcionalidades:
- Configurações gerais.
- Tema.
- Idioma.
- Preferências do editor.
- Configuração de IA.
- Gerenciamento de credenciais.
- Diretório de projetos.
- Backups.
- Restauração.
- Importação.
- Exportação de projetos.
- Diagnóstico.
- Logs.

---

# 17. MODELO DE DADOS

## 17.1. Entidades principais

- Project
- Book
- Part
- Chapter
- Scene
- Document
- Character
- CharacterTrait
- Relationship
- WorldEntity
- Location
- Organization
- Event
- Timeline
- TimelineEvent
- PlotThread
- PlotCard
- Note
- Asset
- Tag
- CanonDecision
- DocumentVersion
- AIConversation
- AIMessage
- AIProviderConfiguration
- PublishingPreset

## 17.2. Regras

1. Todas as entidades devem possuir identificadores estáveis.
2. Relações devem utilizar identificadores, nunca depender exclusivamente de nomes.
3. Registros excluídos devem respeitar integridade referencial.
4. Dados importantes devem possuir histórico de alterações.
5. A estrutura deve permitir migrações futuras.
6. Dados de projetos diferentes devem permanecer isolados.
7. Campos personalizados devem possuir estrutura validável.

---

# 18. ARMAZENAMENTO E BACKUPS

## 18.1. Modelo

SQLite para dados estruturados e arquivos externos para recursos pesados.

## 18.2. Backups

- Backup manual.
- Backup automático configurável.
- Recuperação de backups.
- Validação de integridade.
- Identificação de versões.
- Prevenção de sobrescrita.

## 18.3. Portabilidade

Cada projeto deverá poder ser exportado como pacote independente.

O pacote deverá conter:
- Metadados.
- Banco ou dados estruturados.
- Manuscritos.
- Recursos visuais.
- Configurações necessárias.
- Manifesto de integridade.

Credenciais e chaves de API nunca devem ser incluídas nesses pacotes.

---

# 19. SEGURANÇA

- Utilizar permissões restritas do Tauri.
- Validar operações de arquivos.
- Proteger credenciais.
- Evitar execução arbitrária de comandos.
- Validar arquivos importados.
- Tratar conteúdo externo como não confiável.
- Evitar exposição de informações sensíveis em logs.
- Implementar tratamento de erros.
- Validar operações destrutivas.

---

# 20. DESIGN SYSTEM

## 20.1. Direção visual

O aplicativo deve transmitir:
- Sofisticação.
- Concentração.
- Criatividade.
- Organização.
- Profissionalismo.

## 20.2. Interface

Preferência inicial:
- Dark mode como tema padrão.
- Light mode opcional.
- Sidebar de navegação.
- Área central de trabalho.
- Painéis contextuais.
- Tipografia confortável.
- Hierarquia visual consistente.
- Espaçamento generoso.
- Ícones discretos.

## 20.3. Princípio de experiência

A interface deve evitar excesso de informações simultâneas.

O editor deve oferecer concentração, enquanto as ferramentas de organização devem ser facilmente acessíveis.

---

# 21. ESTRUTURA DE DIRETÓRIOS

Estrutura inicial recomendada:

author-studio/
├── src/
│   ├── app/
│   ├── components/
│   ├── layouts/
│   ├── modules/
│   │   ├── library/
│   │   ├── editor/
│   │   ├── characters/
│   │   ├── worldbuilding/
│   │   ├── relationships/
│   │   ├── timeline/
│   │   ├── plot/
│   │   ├── notes/
│   │   ├── assets/
│   │   ├── ai/
│   │   ├── publishing/
│   │   └── settings/
│   ├── services/
│   ├── shared/
│   ├── hooks/
│   └── types/
│
├── src-tauri/
│   ├── src/
│   │   ├── commands/
│   │   ├── database/
│   │   ├── security/
│   │   ├── storage/
│   │   └── services/
│   ├── capabilities/
│   └── Cargo.toml
│
├── migrations/
├── tests/
├── docs/
├── scripts/
└── package.json

A estrutura poderá evoluir conforme necessidades reais, desde que as responsabilidades arquiteturais sejam preservadas.

---

# 22. ROADMAP

## FASE 0 — FOUNDATION

- Configuração do ambiente.
- Tauri.
- React.
- TypeScript.
- Tailwind.
- Design system.
- SQLite.
- Migrations.
- Arquitetura inicial.
- Navegação principal.

## FASE 1 — CORE WRITING

- Biblioteca.
- Projetos.
- Livros.
- Capítulos.
- Cenas.
- Editor Tiptap.
- Salvamento.
- Histórico.
- Backup básico.

## FASE 2 — WORLD BUILDING

- Character Studio.
- Worldbuilding Studio.
- Relacionamentos.
- Cronologia.
- Campos personalizados.
- Pesquisa interna.

## FASE 3 — NARRATIVE PLANNING

- Plot Board.
- Storyboard.
- Arcos narrativos.
- Linhas de enredo.
- Mapas de relações.
- Verificação temporal.

## FASE 4 — AUTHOR AI

- Arquitetura de providers.
- Anthropic.
- OpenAI.
- Gemini.
- Context Engine.
- Sistema de cânone.
- Histórico de conversas.
- Ferramentas de análise.

## FASE 5 — PUBLISHING

- Motor de exportação.
- PDF.
- EPUB.
- DOCX.
- Modelos editoriais.
- Diagramação.
- Pré-visualização.

## FASE 6 — RELEASE

- Testes completos.
- Otimização.
- Acessibilidade.
- Segurança.
- Instalador Windows.
- Documentação.
- Preparação da versão pública.

---

# 23. CRITÉRIOS DE QUALIDADE

Uma funcionalidade só poderá ser considerada concluída quando:

1. Estiver implementada.
2. Possuir validação de entrada.
3. Possuir tratamento de erros.
4. Persistir corretamente os dados.
5. Funcionar com os demais módulos envolvidos.
6. Possuir testes adequados.
7. Não introduzir regressões conhecidas.
8. Estiver documentada quando necessário.

Não considerar interfaces demonstrativas como funcionalidades concluídas.

Dados fictícios poderão ser utilizados exclusivamente em demonstrações identificadas como tal.

---

# 24. CRITÉRIOS DE CONCLUSÃO DA PRIMEIRA VERSÃO

A primeira versão funcional deverá permitir:

- Criar projetos literários.
- Criar livros.
- Criar capítulos e cenas.
- Escrever manuscritos.
- Salvar e recuperar documentos.
- Criar personagens completos.
- Relacionar personagens.
- Criar entidades de universo.
- Organizar acontecimentos.
- Utilizar pelo menos um provedor de IA.
- Exportar manuscritos em PDF, EPUB e DOCX.
- Criar e restaurar backups.

Os demais recursos serão incorporados progressivamente.

---

# 25. DIRETRIZ FINAL

AUTHOR STUDIO deve ser desenvolvido como um produto de software sustentável, extensível e confiável.

A prioridade não é implementar a maior quantidade possível de recursos rapidamente.

A prioridade é construir uma base sólida, sobre a qual cada funcionalidade possa crescer sem comprometer o restante do sistema.

O escritor deve permanecer no controle de sua obra, de seus dados e de suas decisões criativas.

**AUTHOR STUDIO: da primeira ideia à obra publicada.**