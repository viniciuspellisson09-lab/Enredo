/** Textos da interface em português do Brasil. */
export const ptBR = {
  app: {
    name: 'Enredo',
    tagline: 'Da primeira ideia à obra publicada.',
    skipToContent: 'Pular para o conteúdo',
  },
  nav: {
    label: 'Navegação principal',
    home: 'Início',
    settings: 'Configurações',
  },
  states: {
    loading: 'Carregando…',
    retry: 'Tentar novamente',
    errorTitle: 'Algo deu errado',
    technicalDetails: 'Detalhes técnicos',
  },
  startup: {
    loading: 'Abrindo o Enredo…',
    errorTitle: 'O Enredo não conseguiu iniciar',
    browserTitle: 'O Enredo é um aplicativo de desktop',
    browserDescription:
      'Esta página mostra só a interface. Aberta em um navegador, ela não tem acesso aos seus dados. Feche esta aba e abra o Enredo pelo aplicativo instalado.',
    browserDevHint: 'Em desenvolvimento, este comando abre a janela do aplicativo:',
    errorHint:
      'Nenhum dado foi apagado. Se o problema continuar, guarde uma cópia da pasta de dados antes de qualquer tentativa de reparo.',
  },
  home: {
    title: 'Enredo',
    version: 'Versão {{version}}',
    foundationTitle: 'Versão de fundação',
    foundationBody:
      'Esta versão contém a base do aplicativo: armazenamento local, preferências e diagnóstico. A biblioteca de projetos e o editor de manuscritos chegam na próxima fase.',
    availableTitle: 'Disponível agora',
    appearanceLink: 'Aparência',
    appearanceDescription: 'Escolha entre o tema escuro e o tema claro.',
    diagnosticsLink: 'Diagnóstico',
    diagnosticsDescription: 'Veja a versão do aplicativo e o estado do banco de dados.',
  },
  settings: {
    title: 'Configurações',
    description: 'Preferências do aplicativo neste computador.',
    appearance: {
      title: 'Aparência',
      description: 'O tema vale para todo o aplicativo e fica salvo neste computador.',
      themeLabel: 'Tema',
      dark: 'Escuro',
      darkHint: 'Fundo escuro, indicado para longas sessões de escrita.',
      light: 'Claro',
      lightHint: 'Fundo claro, como papel.',
      saving: 'Salvando…',
      saved: 'Preferência salva',
      saveError: 'Não foi possível salvar o tema.',
    },
    diagnostics: {
      title: 'Diagnóstico',
      description: 'Informações reais desta instalação, úteis para suporte.',
      loading: 'Lendo o estado do aplicativo…',
      refresh: 'Verificar novamente',
      openLogs: 'Abrir pasta de logs',
      openLogsError: 'Não foi possível abrir a pasta de logs.',
      groups: {
        app: 'Aplicativo',
        database: 'Banco de dados',
        folders: 'Pastas',
      },
      fields: {
        appVersion: 'Versão do Enredo',
        tauriVersion: 'Tauri',
        webviewVersion: 'Motor de renderização',
        system: 'Sistema',
        databasePath: 'Arquivo',
        databaseSize: 'Tamanho',
        schemaVersion: 'Versão do esquema',
        sqliteVersion: 'SQLite',
        journalMode: 'Modo de gravação',
        integrity: 'Integridade',
        dataDir: 'Dados',
        logDir: 'Logs',
      },
      schemaVersionValue: '{{current}} de {{latest}}',
      integrityOk: 'Íntegro',
      integrityProblems: 'Problemas encontrados',
      unknown: 'Não disponível',
    },
  },
  errors: {
    VALIDATION: 'Um valor informado não é válido.',
    DATABASE_CORRUPTED:
      'O banco de dados do Enredo está corrompido ou não pôde ser lido. O arquivo não foi alterado.',
    DATABASE_NEWER_THAN_APP:
      'Seus dados foram criados por uma versão mais nova do Enredo. Atualize o aplicativo para abri-los.',
    MIGRATION_FAILED:
      'Não foi possível atualizar o banco de dados para esta versão. Seus dados permanecem como estavam.',
    DATABASE: 'Houve uma falha ao acessar o banco de dados.',
    IO: 'Houve uma falha ao acessar arquivos no disco.',
    STORED_DATA_INVALID: 'Um dado salvo está em formato inválido.',
    INTERNAL: 'Ocorreu um erro inesperado.',
  },
} as const;
