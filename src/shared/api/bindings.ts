// Arquivo gerado a partir dos tipos Rust. Não edite à mão.
// Fonte: crates/author-core e src-tauri/src/commands.
// Para regenerar: pnpm bindings:write

export type Theme = "dark" | "light";

export type ProviderKind = "freellmapi" | "ollama" | "openai" | "anthropic" | "gemini";

export type AiTest = { provider: ProviderKind, outputTokens: number | null, model: string, route: string | null, firstTextMs: number, elapsedMs: number, remainingTokens: number | null, };

export type AiSettings = { enabled: boolean, lastTest: AiTest | null, };

export type AiPreferences = { settings: AiSettings, hasKey: boolean, savedKeys: Array<ProviderKind>, endpoint: string, prompt: string, };

export type AppearanceSettings = { theme: Theme, };

export type ErrorCode = "PRINT_SIZE" | "PRINT_PAGES" | "PRINT_IMAGE" | "PRINT_OVERFLOW" | "PRINT_GLYPH" | "PRINT_STYLE" | "PRINT_LIMIT" | "PUBLICATION_CHANGED" | "PUBLICATION_DESTINATION" | "PUBLICATION_CONTENT" | "AI_AUTHENTICATION" | "AI_CREDENTIAL" | "AI_UNAVAILABLE" | "AI_TIMEOUT" | "AI_QUOTA" | "AI_RESPONSE" | "AI_MODEL" | "AI_CANCELLED" | "AI_BUSY" | "AI_REVIEW_CHANGED" | "CANON_CHANGED" | "AI_BUDGET" | "AI_DISABLED" | "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "DATABASE_CORRUPTED" | "DATABASE_NEWER_THAN_APP" | "MIGRATION_FAILED" | "DATABASE" | "IO" | "STORED_DATA_INVALID" | "INVALID_BACKUP" | "INTERNAL";

export type CommandError = { code: ErrorCode, message: string, };

export type BootstrapInfo = { appVersion: string, appearance: AppearanceSettings, };

export type DatabaseDiagnostics = { 
/**
 * Caminho absoluto do arquivo.
 */
path: string, 
/**
 * Tamanho do arquivo principal em bytes.
 */
sizeBytes: number, 
/**
 * Última migração aplicada.
 */
schemaVersion: number, 
/**
 * Última migração conhecida por esta versão do aplicativo.
 */
latestSchemaVersion: number, sqliteVersion: string, journalMode: string, integrityOk: boolean, 
/**
 * Problemas relatados pelo SQLite; vazio quando `integrity_ok`.
 */
integrityProblems: Array<string>, };

export type DiagnosticsReport = { appVersion: string, tauriVersion: string, 
/**
 * Versão do motor de renderização; ausente se não puder ser lida.
 */
webviewVersion: string | null, os: string, arch: string, dataDir: string, 
/**
 * Pasta que guarda os projetos.
 */
libraryDir: string, logDir: string, database: DatabaseDiagnostics, };

export type ProjectDetails = { name: string, description: string, genre: string, };

export type ProjectSummary = { id: string, name: string, description: string, genre: string, createdAt: string, updatedAt: string, lastOpenedAt: string | null, 
/**
 * Preenchido quando o projeto está arquivado.
 */
archivedAt: string | null, 
/**
 * `false` quando a pasta do projeto não foi encontrada no disco.
 */
available: boolean, 
/**
 * Arquivo da capa (`<sha256>.<ext>`), para pedir a imagem com `cover_get`.
 */
cover: string | null, 
/**
 * Palavras de todos os livros, como estavam ao fechar o projeto.
 */
wordCount: number, 
/**
 * Soma das metas dos livros que têm meta.
 */
wordGoal: number | null, };

export type NodeKind = "part" | "chapter" | "scene";

export type BookDetails = { title: string, subtitle: string, genre: string, description: string, 
/**
 * Meta de palavras do livro; nula quando não há meta.
 */
wordGoal: number | null, };

export type Book = { id: string, title: string, subtitle: string, genre: string, description: string, position: number, 
/**
 * Preenchido quando o livro está arquivado.
 */
archivedAt: string | null, createdAt: string, updatedAt: string, 
/**
 * Quantos itens de cada tipo o livro tem, fora da lixeira.
 */
partCount: number, chapterCount: number, sceneCount: number, 
/**
 * Palavras dos textos do livro, fora da lixeira.
 */
wordCount: number, 
/**
 * Meta de palavras do livro, se houver.
 */
wordGoal: number | null, 
/**
 * Arquivo da capa (`<sha256>.<ext>`), para pedir a imagem com `cover_get`.
 */
cover: string | null, };

export type NodeDetails = { title: string, summary: string, };

export type NewNode = { kind: NodeKind, 
/**
 * Onde o item entra; `None` é a raiz do livro. Ele vai para o fim.
 */
parentId: string | null, title: string, };

export type ManuscriptNode = { id: string, bookId: string, parentId: string | null, kind: NodeKind, title: string, summary: string, 
/**
 * Ordem entre os irmãos, a partir de zero.
 */
position: number, createdAt: string, updatedAt: string, 
/**
 * Palavras do texto do próprio item. Zero para quem não tem texto:
 * partes e capítulos divididos em cenas.
 */
wordCount: number, };

export type BookOutline = { book: Book, nodes: Array<ManuscriptNode>, };

export type PublicationTemplate = "novel" | "critique";

export type PageSizePreset = "a5" | "trade14x21" | "trade16x23" | "a4" | "custom";

export type PageMargins = { innerMm: number, outerMm: number, topMm: number, bottomMm: number, };

export type PublicationFont = "literata" | "ibmPlexSans" | "mono";

export type TextAlignment = "justify" | "left";

export type ChapterStyle = "classic" | "leftAligned" | "minimal";

export type ChapterBreak = "newPage" | "oddPage" | "continuous";

export type RunningHeader = "none" | "bookAndChapter" | "authorAndBook";

export type RunningFooter = "none" | "pageNumberCenter" | "pageNumberOuter" | "bookTitleAndPage";

export type PageNumberStart = "content" | "firstPage";

export type PageNumbering = { enabled: boolean, startAt: PageNumberStart, suppressOnChapterFirstPage: boolean, };

export type PublicationLayout = { pageSize: PageSizePreset, customWidthMm: number, customHeightMm: number, margins: PageMargins, fontFamily: PublicationFont, fontSizePt: number, lineHeight: number, firstLineIndentMm: number, paragraphSpacingPt: number, alignment: TextAlignment, chapterStyle: ChapterStyle, chapterBreak: ChapterBreak, runningHeader: RunningHeader, runningFooter: RunningFooter, pageNumbering: PageNumbering, };

export type PageSide = "odd" | "even";

export type PrintSectionKind = "opening" | "body" | "closing" | "blank";

export type PrintRun = { text: string, bold: boolean, italic: boolean, underline: boolean, strike: boolean, };

export type PrintBlock = { "kind": "titlePage", title: string, subtitle: string, author: string, } | { "kind": "editorialHeading", text: string, } | { "kind": "partHeading", text: string, } | { "kind": "chapterHeading", number: number, title: string, } | { "kind": "sceneHeading", text: string, } | { "kind": "sceneBreak" } | { "kind": "paragraph", runs: Array<PrintRun>, indent: boolean, } | { "kind": "blockquote", runs: Array<PrintRun>, } | { "kind": "listItem", marker: string, depth: number, runs: Array<PrintRun>, } | { "kind": "tocLine", id: string, title: string, number: number | null, level: number, pageNumber: number | null, };

export type PrintPage = { index: number, pageNumber: number | null, side: PageSide, isBlank: boolean, isChapterFirstPage: boolean, sectionKind: PrintSectionKind, chapterTitle: string | null, nodeId: string | null, marginLeftMm: number, marginRightMm: number, headerText: string | null, footerLeft: string | null, footerCenter: string | null, footerRight: string | null, blocks: Array<PrintBlock>, };

export type PrintPreview = { pageWidthMm: number, pageHeightMm: number, layout: PublicationLayout, totalPages: number, pages: Array<PrintPage>, };

export type EditorialElementKind = "titlePage" | "credits" | "dedication" | "epigraph" | "preface" | "toc" | "acknowledgments" | "biography";

export type EditorialElement = { kind: EditorialElementKind, enabled: boolean, };

export type EditorialTexts = { credits: string, dedication: string, epigraph: string, preface: string, acknowledgments: string, biography: string, };

export type PublicationEdition = { bookId: string, schemaVersion: number, template: PublicationTemplate, author: string, sceneTitles: boolean, coverAssetId: string | null, cover: CoverSpec | null, opening: Array<EditorialElement>, closing: Array<EditorialElement>, texts: EditorialTexts, layout: PublicationLayout, };

export type PublicationEditionInput = { template: PublicationTemplate, author: string, sceneTitles: boolean, coverAssetId: string | null, cover: CoverSpec | null, opening: Array<EditorialElement>, closing: Array<EditorialElement>, texts: EditorialTexts, layout: PublicationLayout, };

export type ChapterRange = { first: string, last: string, };

export type CoverCrop = { assetId: string, zoom: number, x: number, y: number, dim: number, };

export type CoverLabel = { text: string, points: number, top: number, centered: boolean, bold: boolean, };

export type CoverPanel = { background: string, ink: string, crop: CoverCrop | null, labels: Array<CoverLabel>, };

export type PrintMeasures = { bleed: number, spine: number, confirmedPages: number, };

export type CoverSpec = { width: number, height: number, front: CoverPanel, back: CoverPanel | null, measures: PrintMeasures | null, };

export type DocxStyle = { name: string, pageBreak: boolean, };

export type ReadingOptions = { language: string, coverDescription: string | null, };

export type ReadingSection = { word?: DocxStyle, file: string, title: string, level: number, body: string, };

export type ReadingPreview = { reviewId: string, sections: Array<PublicationSection>, emptyElements: Array<EditorialElementKind>, omittedChapters: number, words: number, canExport: boolean, language: string, spine: Array<ReadingSection>, coverPng: string | null, };

export type PdfOutput = "interior" | "front" | "spread";

export type PublicationOptions = { bookId: string, chapters: ChapterRange | null, sceneTitles: boolean, opening: Array<EditorialElement> | null, closing: Array<EditorialElement> | null, };

export type PublicationSection = { id: string, kind: NodeKind, title: string, empty: boolean, };

export type TocEntry = { id: string, kind: NodeKind, title: string, number: number | null, level: number, pageNumber: number | null, pageIndex: number | null, };

export type PublicationPreview = { reviewId: string, text: string, sections: Array<PublicationSection>, toc: Array<TocEntry>, emptyElements: Array<EditorialElementKind>, omittedChapters: number, words: number, canExport: boolean, print: PrintPreview, };

export type TrashKind = "book" | "part" | "chapter" | "scene";

export type TrashItem = { id: string, kind: TrashKind, title: string, deletedAt: string, 
/**
 * Livro a que o item pertence (o próprio, quando o item é um livro).
 */
bookId: string, bookTitle: string, 
/**
 * Onde o item estava, quando não era na raiz do livro.
 */
parentTitle: string | null, 
/**
 * Itens que foram para a lixeira junto com este e voltam com ele.
 */
descendantCount: number, 
/**
 * `false` quando o lugar de origem também está na lixeira: é preciso
 * restaurar antes o livro, a parte ou o capítulo a que o item pertence.
 */
restorable: boolean, };

export type StructureProblemKind = "MISSING_BOOK" | "MISSING_PARENT" | "PARENT_IN_ANOTHER_BOOK" | "INVALID_PLACEMENT" | "UNKNOWN_KIND" | "CYCLE" | "PARENT_IN_TRASH" | "POSITION_OUT_OF_SEQUENCE" | "TEXT_OUTSIDE_LEAF" | "TEXT_INTEGRITY";

export type StructureProblem = { kind: StructureProblemKind, nodeId: string, };

export type TextDocument = { nodeId: string, 
/**
 * JSON do editor.
 */
content: unknown, schemaVersion: number, 
/**
 * Sobe a cada salvamento. Zero significa que o texto nunca foi salvo.
 */
revision: number, wordCount: number, charCount: number, 
/**
 * Nulo enquanto o texto nunca foi salvo.
 */
updatedAt: string | null, 
/**
 * Falso quando o conteúdo gravado não confere com o hash guardado junto
 * com ele, sinal de que o arquivo foi alterado fora do aplicativo.
 */
intact: boolean, };

export type DocumentSaved = { nodeId: string, revision: number, wordCount: number, charCount: number, updatedAt: string, 
/**
 * Palavras escritas hoje no projeto, já contando este salvamento.
 */
wordsToday: number, };

export type VersionKind = "auto" | "manual" | "beforeRestore" | "beforeReplace";

export type DocumentVersion = { id: string, 
/**
 * Revisão do texto que a versão guarda.
 */
revision: number, kind: VersionKind, 
/**
 * Nome dado pelo autor (só nas versões manuais).
 */
label: string, wordCount: number, charCount: number, createdAt: string, };

export type VersionContent = { version: DocumentVersion, 
/**
 * JSON do editor.
 */
content: unknown, };

export type ChangedText = { nodeId: string, bookId: string, bookTitle: string, kind: NodeKind, title: string, 
/**
 * Último salvamento confirmado.
 */
savedAt: string, };

export type PreviousSession = { startedAt: string, 
/**
 * Textos salvos durante aquela sessão, do mais recente para o mais antigo.
 */
changedTexts: Array<ChangedText>, };

export type BackupKind = "manual" | "auto" | "beforeDelete";

export type BackupEntry = { 
/**
 * Nome do arquivo, sem pasta.
 */
fileName: string, projectId: string, projectName: string, kind: BackupKind, createdAt: string, appVersion: string, sizeBytes: number, };

export type BackupProblem = "notAnArchive" | "missingManifest" | "invalidManifest" | "unsupportedFormat" | "unexpectedEntry" | "tooLarge" | "checksumMismatch" | "newerThanApp" | "damagedDatabase";

export type BackupCheck = { "status": "valid", token: string, backup: BackupEntry, } | { "status": "invalid", fileName: string, problem: BackupProblem, };

export type BackupSettingsView = { autoEnabled: boolean, keep: number, 
/**
 * Pasta em uso, para mostrar.
 */
folder: string, 
/**
 * `false` quando é a pasta padrão.
 */
customFolder: boolean, };

export type BackupOptions = { autoEnabled: boolean, keep: number, };

export type WritingProgress = { 
/**
 * Data local, `AAAA-MM-DD`.
 */
day: string, 
/**
 * Palavras escritas no dia: a soma das diferenças de cada salvamento.
 * Fica negativa num dia em que mais se cortou do que se escreveu.
 */
wordsToday: number, 
/**
 * Meta diária do projeto, se houver.
 */
dailyGoal: number | null, };

export type CommentKind = "comment" | "note";

export type Comment = { id: string, nodeId: string, kind: CommentKind, body: string, 
/**
 * Trecho comentado quando o comentário foi criado (vazio numa nota).
 */
quote: string, resolvedAt: string | null, createdAt: string, updatedAt: string, };

export type NewComment = { kind: CommentKind, body: string, 
/**
 * Trecho selecionado. Ignorado numa nota; encurtado se for longo.
 */
quote: string, };

export type SearchQuery = { text: string, 
/**
 * Diferencia maiúsculas de minúsculas.
 */
matchCase: boolean, 
/**
 * Só palavras inteiras.
 */
wholeWord: boolean, };

export type SearchSnippet = { before: string, matched: string, after: string, };

export type TextMatches = { nodeId: string, count: number, 
/**
 * Até [`SNIPPETS_PER_TEXT`] trechos.
 */
snippets: Array<SearchSnippet>, };

export type BookSearch = { texts: Array<TextMatches>, total: number, };

export type ReplacedText = { nodeId: string, 
/**
 * Revisão nova do texto.
 */
revision: number, replaced: number, wordCount: number, charCount: number, };

export type BookReplace = { texts: Array<ReplacedText>, total: number, };

export type FieldType = "shortText" | "longText" | "number" | "boolean" | "date" | "choice" | "multiChoice" | "textList" | "entityRef" | "image";

export type CategoryGroup = "characters" | "world";

export type Category = { id: string, name: string, 
/**
 * Chave das categorias prontas (`character`, `city`…); nula nas do autor.
 */
builtInKey: string | null, group: CategoryGroup, 
/**
 * Modelo das fichas novas.
 */
templateId: string, position: number, hidden: boolean, 
/**
 * Fichas fora da lixeira.
 */
entityCount: number, };

export type ChoiceOption = { 
/**
 * Vazio numa opção nova: o núcleo cria o id.
 */
id: string, label: string, };

export type FieldOptions = { 
/**
 * Escolha única ou múltipla.
 */
choices: Array<ChoiceOption>, 
/**
 * Referência a ficha: categorias aceitas (vazio = todas).
 */
categories: Array<string>, };

export type TemplateField = { id: string, 
/**
 * Chave estável dos campos prontos (`birth_date`…); nula nos do autor.
 */
key: string | null, label: string, fieldType: FieldType, options: FieldOptions, position: number, };

export type TemplateSection = { id: string, key: string | null, title: string, position: number, 
/**
 * Oculta em todas as fichas do modelo.
 */
hidden: boolean, fields: Array<TemplateField>, };

export type Template = { id: string, name: string, builtInKey: string | null, sections: Array<TemplateSection>, };

export type TemplateSummary = { id: string, name: string, builtInKey: string | null, 
/**
 * Fichas (fora da lixeira) que usam o modelo.
 */
entityCount: number, };

export type NewCategory = { name: string, group: CategoryGroup, 
/**
 * Modelo a usar; sem modelo, a categoria ganha um modelo novo e curto.
 */
templateId: string | null, 
/**
 * Com `template_id`: a categoria ganha uma cópia própria desse modelo,
 * com o nome dela, em vez de dividir o mesmo modelo.
 */
copyTemplate: boolean, };

export type NewField = { label: string, fieldType: FieldType, options: FieldOptions, };

export type EntitySummary = { id: string, categoryId: string, name: string, summary: string, aliases: Array<string>, 
/**
 * Imagem principal (um arquivo do acervo).
 */
imageAssetId: string | null, tags: Array<string>, updatedAt: string, };

export type FieldValue = { fieldId: string, value: unknown, };

export type OutsideValue = { fieldId: string, label: string, fieldType: FieldType, value: unknown, };

export type EntitySheet = { id: string, categoryId: string, name: string, summary: string, aliases: Array<string>, 
/**
 * Imagem principal (um arquivo do acervo).
 */
imageAssetId: string | null, tags: Array<string>, template: Template, values: Array<FieldValue>, 
/**
 * Seções ocultas só nesta ficha.
 */
hiddenSections: Array<string>, outsideValues: Array<OutsideValue>, createdAt: string, updatedAt: string, };

export type ChangeTarget = "name" | "summary" | "aliases" | "field";

export type EntityChange = { id: string, target: ChangeTarget, fieldId: string | null, 
/**
 * Rótulo do campo (mesmo que ele tenha saído do modelo).
 */
fieldLabel: string | null, 
/**
 * Nulo quando estava vazio.
 */
oldValue: unknown, newValue: unknown, changedAt: string, };

export type RelationshipType = { id: string, name: string, 
/**
 * Chave dos tipos prontos (`friendship`, `mentorship`…); nula nos do autor.
 */
builtInKey: string | null, 
/**
 * Tipos com direção se leem diferente de cada lado. Não muda depois de criado.
 */
directed: boolean, 
/**
 * Como a relação se lê a partir da primeira ficha.
 */
forwardLabel: string, 
/**
 * Como se lê a partir da segunda; só nos tipos com direção.
 */
reverseLabel: string | null, position: number, 
/**
 * Oculto na hora de criar relações; as que já existem continuam.
 */
hidden: boolean, 
/**
 * Relações entre fichas fora da lixeira.
 */
relationshipCount: number, };

export type NewRelationshipType = { name: string, directed: boolean, forwardLabel: string, 
/**
 * Obrigatório nos tipos com direção; ignorado nos outros.
 */
reverseLabel: string | null, };

export type RelationshipTypeLabels = { name: string, forwardLabel: string, reverseLabel: string | null, };

export type RelationshipDirection = "outgoing" | "incoming";

export type RelatedEntity = { id: string, name: string, categoryId: string, };

export type AnchorKind = "event" | "node";

export type RelationshipAnchor = { kind: AnchorKind, id: string, 
/**
 * Nome do acontecimento ou título do item (pode ser vazio).
 */
label: string, 
/**
 * Onde o marco está: o nome da categoria ou o título do livro.
 */
group: string, 
/**
 * Só nos itens do manuscrito.
 */
nodeKind: NodeKind | null, 
/**
 * Livro do item do manuscrito, para abrir o texto.
 */
bookId: string | null, };

export type RelationshipPoint = { id: string, 
/**
 * Nulo quando o ponto não tem marco ou o marco foi apagado de vez.
 */
anchor: RelationshipAnchor | null, state: string, intensity: number | null, note: string, };

export type EntityRelationship = { id: string, typeId: string, direction: RelationshipDirection, other: RelatedEntity, description: string, history: string, intensity: number | null, state: string, points: Array<RelationshipPoint>, updatedAt: string, };

export type NewRelationship = { typeId: string, 
/**
 * Primeira ficha (lê a frase de ida).
 */
sourceId: string, 
/**
 * Segunda ficha.
 */
targetId: string, state: string, intensity: number | null, };

export type MapQuery = { 
/**
 * Ficha no centro; sem ela, o mapa geral.
 */
centerId: string | null, 
/**
 * Distância a partir da ficha central: 1 ou 2.
 */
distance: number, 
/**
 * Categorias mostradas; vazio = todas.
 */
categoryIds: Array<string>, 
/**
 * Tipos de relação mostrados; vazio = todos.
 */
typeIds: Array<string>, 
/**
 * "Como estavam até o capítulo X".
 */
untilNodeId: string | null, };

export type MapNode = { id: string, name: string, categoryId: string, 
/**
 * Passos até a ficha central (0 = ela mesma); nulo no mapa geral.
 */
distance: number | null, 
/**
 * Fios do nó neste mapa.
 */
degree: number, };

export type MapEdge = { id: string, typeId: string, sourceId: string, targetId: string, 
/**
 * Estado da relação (no capítulo escolhido, se houver).
 */
state: string, intensity: number | null, };

export type MapChapter = { id: string, title: string, bookTitle: string, };

export type RelationshipGraph = { 
/**
 * Nós em ordem estável (distância, depois nome), a mesma do desenho.
 */
nodes: Array<MapNode>, edges: Array<MapEdge>, 
/**
 * A ficha central que valeu (nula se não foi pedida ou está na lixeira).
 */
centerId: string | null, until: MapChapter | null, 
/**
 * Relações que ainda não começaram no capítulo escolhido.
 */
notYet: number, 
/**
 * Fichas do filtro sem nenhuma relação (só no mapa geral).
 */
unconnected: number, };

export type MapPin = { entityId: string, x: number, y: number, };

export type SavedMapSummary = { id: string, name: string, position: number, updatedAt: string, };

export type SavedMap = { id: string, name: string, query: MapQuery, 
/**
 * Posições fixadas de fichas fora da lixeira.
 */
pins: Array<MapPin>, updatedAt: string, };

export type RelationshipDetails = { description: string, history: string, intensity: number | null, state: string, };

export type PointDetails = { 
/**
 * Um acontecimento ou um item do manuscrito, nunca os dois.
 */
eventId: string | null, nodeId: string | null, state: string, intensity: number | null, note: string, };

export type CalendarMonth = { name: string, days: number, };

export type CalendarEra = { 
/**
 * Vazio numa era nova: o núcleo cria o id. As datas guardam a era pelo id.
 */
id: string, name: string, abbreviation: string, 
/**
 * Conta os anos para trás ("500 a.C." vem antes de "400 a.C."). Só a primeira era.
 */
backward: boolean, 
/**
 * Anos que a era dura; obrigatório nas eras para a frente que não são a última.
 */
lengthYears: number | null, };

export type LeapRule = { "kind": "none" } | { "kind": "gregorian" } | { "kind": "every", years: number, month: number, days: number, };

export type Calendar = { id: string, name: string, 
/**
 * `gregorian` no calendário pronto, que não pode ser mudado nem excluído.
 */
builtInKey: string | null, 
/**
 * Calendário das datas que não dizem qual é o delas.
 */
isDefault: boolean, months: Array<CalendarMonth>, eras: Array<CalendarEra>, 
/**
 * Nomes dos dias da semana; vazio quando o calendário não tem semana.
 */
weekDays: Array<string>, 
/**
 * Dia da semana (posição em `week_days`) do primeiro dia do ano base.
 */
weekOffset: number, hoursPerDay: number, leap: LeapRule, 
/**
 * Dia da linha comum em que começa o ano base deste calendário.
 */
epochDay: number, 
/**
 * Dia do calendário gregoriano em que cai o 1º dia do ano 1 deste calendário.
 */
startsOn: DateParts, position: number, 
/**
 * Datas que usam este calendário (fichas, acontecimentos e períodos).
 */
dateCount: number, };

export type CalendarDraft = { name: string, months: Array<CalendarMonth>, eras: Array<CalendarEra>, weekDays: Array<string>, weekOffset: number, hoursPerDay: number, leap: LeapRule, 
/**
 * Em que dia (de outro calendário) cai o 1º dia do ano 1 deste.
 */
startsOn: DateParts, };

export type DatePrecision = "year" | "month" | "day" | "hour" | "minute";

export type DateParts = { calendarId?: string | null, era?: string | null, year: number, month?: number | null, day?: number | null, hour?: number | null, minute?: number | null, };

export type EventParticipant = { entity: RelatedEntity, role: string, };

export type EventDetails = { entityId: string, start: DateParts | null, end: DateParts | null, participants: Array<EventParticipant>, 
/**
 * Capítulos e cenas ligados, na ordem do manuscrito.
 */
nodes: Array<RelationshipAnchor>, };

export type EventDatesInput = { start: DateParts | null, end: DateParts | null, };

export type TimelineEvent = { id: string, name: string, summary: string, 
/**
 * As datas como foram escritas.
 */
start: DateParts | null, end: DateParts | null, 
/**
 * As mesmas datas no calendário pedido, na mesma precisão.
 */
startShown: DateParts | null, endShown: DateParts | null, 
/**
 * Dia da semana do início, no calendário pedido (se ele tem semana e a data tem dia).
 */
startWeekDay: string | null, 
/**
 * Acontecimentos com o mesmo começo têm o mesmo número (simultâneos).
 */
slot: number, participants: Array<RelatedEntity>, 
/**
 * Períodos que cobrem o acontecimento.
 */
periodIds: Array<string>, 
/**
 * Começo e fim (inclusive) em dias da linha comum, para a régua; zero
 * nos acontecimentos sem data.
 */
startDay: number, endDay: number, 
/**
 * Lugares do acontecimento e os lugares que os contêm ("fica em").
 */
placeIds: Array<string>, 
/**
 * Linhas de enredo das cenas ligadas ao acontecimento (e das cenas de um
 * capítulo ligado).
 */
threadIds: Array<string>, };

export type Period = { id: string, name: string, description: string, start: DateParts, 
/**
 * Sem fim, o período segue até hoje na história.
 */
end: DateParts | null, startShown: DateParts, endShown: DateParts | null, 
/**
 * Em dias da linha comum, para a régua; sem fim, nulo.
 */
startDay: number, endDay: number | null, };

export type PeriodInput = { name: string, description: string, start: DateParts, end: DateParts | null, };

export type WarningKind = "endBeforeStart" | "twoPlacesAtOnce" | "beforeBirth" | "afterDeath" | "outsideCalendar" | "sceneOutOfOrder" | "relationshipOutOfOrder";

export type TimelineWarning = { 
/**
 * A regra e os itens envolvidos; é por ela que se marca como intencional.
 */
key: string, kind: WarningKind, 
/**
 * O acontecimento do aviso.
 */
event: RelatedEntity | null, 
/**
 * O outro acontecimento (em `twoPlacesAtOnce` e na relação fora de ordem).
 */
otherEvent: RelatedEntity | null, 
/**
 * A ficha envolvida (quem participa, ou uma ponta da relação).
 */
entity: RelatedEntity | null, 
/**
 * A outra ponta da relação.
 */
otherEntity: RelatedEntity | null, relationshipId: string | null, 
/**
 * Capítulos ou cenas: a que está fora da ordem primeiro, depois a outra.
 */
scenes: Array<RelationshipAnchor>, 
/**
 * O período do aviso (em `endBeforeStart` e `outsideCalendar`).
 */
periodId: string | null, periodName: string | null, };

export type CheckSeverity = "conflict" | "notice";

export type IgnoredCheck = { reason: string, at: string, };

export type TimelineCheck = { warning: TimelineWarning, severity: CheckSeverity, 
/**
 * Marcado como intencional, com o motivo.
 */
ignored: IgnoredCheck | null, };

export type TimelineChecks = { checks: Array<TimelineCheck>, openConflicts: number, openNotices: number, };

export type MarkLevel = "year" | "month" | "day";

export type RulerMark = { day: number, label: string, level: MarkLevel, };

export type LaneKind = "character" | "place" | "thread";

export type TimelineView = { id: string, name: string, laneKind: LaneKind, 
/**
 * Fichas ou linhas fora da lixeira, na ordem do autor.
 */
laneIds: Array<string>, updatedAt: string, };

export type TimelineViewInput = { name: string, laneKind: LaneKind, laneIds: Array<string>, };

export type Timeline = { 
/**
 * Calendário em que `startShown` e `endShown` estão escritos.
 */
calendarId: string, 
/**
 * Acontecimentos datados, em ordem.
 */
events: Array<TimelineEvent>, 
/**
 * Acontecimentos sem data, na ordem do autor.
 */
undated: Array<TimelineEvent>, 
/**
 * Períodos, pelo começo.
 */
periods: Array<Period>, 
/**
 * Marcas do eixo da régua, do começo ao fim da linha do tempo.
 */
marks: Array<RulerMark>, };

export type AssetGroup = "image" | "document" | "audio";

export type AssetSummary = { id: string, name: string, mime: string, group: AssetGroup, 
/**
 * Extensão do arquivo guardado (`png`, `pdf`…).
 */
extension: string, byteSize: number, width: number | null, height: number | null, folderId: string | null, tags: Array<string>, 
/**
 * De onde veio (um endereço, "foto minha"…), como o autor escreveu.
 */
source: string, description: string, createdAt: string, updatedAt: string, };

export type AssetFields = { name: string, source: string, description: string, folderId: string | null, };

export type NoteRef = { id: string, title: string, };

export type AssetDetails = { asset: AssetSummary, 
/**
 * Fichas a que o arquivo está ligado.
 */
entities: Array<RelatedEntity>, 
/**
 * Notas em que ele está anexado.
 */
notes: Array<NoteRef>, 
/**
 * Fichas que usam a imagem como imagem principal ou num campo de imagem.
 */
imageOf: Array<RelatedEntity>, 
/**
 * A imagem é a capa do projeto ou de um livro.
 */
usedAsCover: boolean, };

export type AssetFolder = { id: string, name: string, position: number, 
/**
 * Arquivos fora da lixeira nesta pasta.
 */
assetCount: number, };

export type RejectReason = "unsupported" | "tooLarge" | "mismatch" | "unreadable";

export type RejectedFile = { name: string, reason: RejectReason, };

export type ImportReport = { imported: Array<AssetSummary>, 
/**
 * Arquivos que já estavam no acervo (o mesmo conteúdo): nada foi copiado.
 */
duplicates: Array<AssetSummary>, rejected: Array<RejectedFile>, };

export type AssetTrashItem = { id: string, name: string, group: AssetGroup, deletedAt: string, };

export type EntityAttachments = { entityId: string, notes: Array<NoteRef>, assets: Array<AssetSummary>, };

export type NoteSummary = { id: string, title: string, 
/**
 * Vazia quando a nota não tem categoria.
 */
category: string, tags: Array<string>, wordCount: number, createdAt: string, updatedAt: string, };

export type LinkedKind = "entity" | "node";

export type LinkedItem = { kind: LinkedKind, id: string, 
/**
 * Nome da ficha ou título do capítulo/cena (pode ser vazio).
 */
label: string, 
/**
 * Categoria da ficha ou título do livro.
 */
group: string, 
/**
 * Só nas fichas: a categoria, para abrir no lugar certo.
 */
categoryId: string | null, 
/**
 * Só nos capítulos e cenas.
 */
nodeKind: NodeKind | null, };

export type NoteUrl = { id: string, title: string, url: string, };

export type NoteUrlInput = { title: string, url: string, };

export type Note = { 
/**
 * Texto no formato do editor (o mesmo do manuscrito).
 */
content: unknown, links: Array<LinkedItem>, urls: Array<NoteUrl>, attachments: Array<AssetSummary>, id: string, title: string, 
/**
 * Vazia quando a nota não tem categoria.
 */
category: string, tags: Array<string>, wordCount: number, createdAt: string, updatedAt: string, };

export type NoteFields = { title: string, category: string, };

export type LinkTarget = { entityId: string | null, nodeId: string | null, };

export type NoteTrashItem = { id: string, title: string, deletedAt: string, };

export type SearchKind = "node" | "entity" | "relationship" | "note" | "thread" | "card";

export type SnippetPart = { text: string, hit: boolean, };

export type SearchTarget = { "kind": "node", bookId: string, nodeId: string, nodeKind: NodeKind, } | { "kind": "entity", entityId: string, categoryId: string, group: CategoryGroup, } | { "kind": "relationship", entityId: string, categoryId: string, group: CategoryGroup, } | { "kind": "note", noteId: string, } | { "kind": "thread", threadId: string, } | { "kind": "card", boardId: string, cardId: string, };

export type SearchHit = { kind: SearchKind, 
/**
 * Título do item (nome da ficha; numa relação, "Inês · Bento").
 */
title: string, 
/**
 * Onde fica: livro, categoria, tipo da relação, categoria da nota.
 */
context: string, snippet: Array<SnippetPart>, target: SearchTarget, };

export type SourceReason = "selection" | "current" | "linked" | "mention" | "search";

export type ContextRequest = { nodeId: string | null, selection: string | null, includeCurrent: boolean, includeDrafts: boolean, kinds: Array<SearchKind>, query: string, excluded: Array<string>, budget: number, };

export type ContextSource = { facts: Array<CanonFact>, key: string, version: string, reason: SourceReason, hit: SearchHit, excerpt: string, truncated: boolean, tokens: number, };

export type ContextReview = { reviewId: string, sources: Array<ContextSource>, tokens: number, limited: boolean, };

export type WritingMode = "analyze" | "continuity" | "narrative" | "character" | "planning" | "research" | "revise" | "suggest";

export type WritingRequest = { provider: ProviderKind, model: string, context: ContextRequest, reviewId: string, conversationId: string | null, previousTurnId: string | null, mode: WritingMode, instruction: string, };

export type AiConversation = { id: string, title: string, updatedAt: string, };

export type CanonStatus = "unclassified" | "canon" | "provisional" | "proposal" | "deprecated";

export type CanonLabel = { target: string, status: CanonStatus, };

export type CanonFact = { document: boolean, target: string, label: string, value: string, status: CanonStatus, };

export type Evidence = { source: number, quote: string, };

export type Proposal = { source: number, field: number, value: string, };

export type Finding = { first: Evidence, second: Evidence, reason: string, proposal: Proposal | null, };

export type ContinuityIssue = { finding: Finding, accepted: boolean | null, decidedAt: string | null, };

export type EditorialFocus = "pacing" | "dialogue" | "conflict" | "motivation" | "behavior" | "development" | "arc" | "chapter" | "scene" | "reference";

export type EditorialItem = { focus: EditorialFocus, reading: string, suggestion: string | null, evidence: Array<Evidence>, };

export type EditorialReport = { items: Array<EditorialItem>, gap: string | null, };

export type AiTurn = { id: string, conversationId: string, previousTurnId: string | null, createdAt: string, mode: WritingMode, instruction: string, answer: string, sources: Array<ContextSource>, metrics: AiTest, issues: Array<ContinuityIssue>, editorial: EditorialReport | null, };

export type SceneCast = { nodeId: string, linked: Array<EntitySummary>, 
/**
 * Fichas cujo nome ou apelido aparece no texto salvo e que ainda não
 * estão ligadas. Nada é ligado sozinho.
 */
suggested: Array<EntitySummary>, cards: Array<ThreadCard>, };

export type Appearance = { nodeId: string, nodeKind: NodeKind, title: string, bookId: string, bookTitle: string, };

export type ThreadKind = "main" | "subplot" | "character";

export type ThreadStatus = "open" | "resolved" | "dropped";

export type PlanStatus = "idea" | "draft" | "revision" | "done";

export type CardKind = "scene" | "conflict" | "twist" | "goal" | "reveal" | "other";

export type PlotTarget = "thread" | "card" | "scene" | "arc" | "arcPoint";

export type PlotTrashKind = "thread" | "board" | "card" | "arc";

export type BoardStarter = "blank" | "threeActs" | "fourParts" | "chapters";

export type PlotEntity = { id: string, name: string, categoryId: string, };

export type ThreadRef = { id: string, name: string, kind: ThreadKind, tone: number, };

export type PlotThread = { id: string, name: string, description: string, kind: ThreadKind, status: ThreadStatus, tone: number, 
/**
 * A ficha de quem a linha conta o arco (fora da lixeira).
 */
entity: PlotEntity | null, position: number, 
/**
 * Cenas fora da lixeira que passam pela linha.
 */
sceneCount: number, 
/**
 * Cartões fora da lixeira com a linha (na faixa ou marcada).
 */
cardCount: number, createdAt: string, updatedAt: string, };

export type ThreadFields = { name: string, description: string, kind: ThreadKind, status: ThreadStatus, tone: number, entityId: string | null, };

export type ScenePlan = { nodeId: string, status: PlanStatus | null, 
/**
 * Ponto de vista (fora da lixeira).
 */
pov: PlotEntity | null, goal: string, conflict: string, outcome: string, threads: Array<ThreadRef>, };

export type ScenePlanFields = { status: PlanStatus | null, povEntityId: string | null, goal: string, conflict: string, outcome: string, };

export type BoardSummary = { id: string, name: string, description: string, position: number, 
/**
 * Cartões fora da lixeira.
 */
cardCount: number, createdAt: string, updatedAt: string, };

export type BoardColumn = { id: string, name: string, position: number, };

export type BoardLane = { id: string, thread: ThreadRef, position: number, };

export type PlotScene = { id: string, title: string, bookId: string, bookTitle: string, };

export type PlotCard = { id: string, boardId: string, columnId: string, 
/**
 * Nula = "sem linha" (ou a faixa saiu do quadro).
 */
laneId: string | null, 
/**
 * Ordem dentro da casa (coluna e faixa).
 */
position: number, title: string, summary: string, kind: CardKind, 
/**
 * A do cartão; quando ele aponta para uma cena, a da cena.
 */
status: PlanStatus | null, 
/**
 * A cena (fora da lixeira) para onde o cartão aponta.
 */
scene: PlotScene | null, entities: Array<PlotEntity>, threads: Array<ThreadRef>, createdAt: string, updatedAt: string, };

export type Board = { columns: Array<BoardColumn>, lanes: Array<BoardLane>, 
/**
 * Cartões fora da lixeira, por coluna, faixa e posição.
 */
cards: Array<PlotCard>, id: string, name: string, description: string, position: number, 
/**
 * Cartões fora da lixeira.
 */
cardCount: number, createdAt: string, updatedAt: string, };

export type BoardFields = { name: string, description: string, };

export type NewBoard = { name: string, description: string, starter: BoardStarter, 
/**
 * Só com `chapters`: o livro de onde vêm as colunas.
 */
bookId: string | null, };

export type CardFields = { title: string, summary: string, kind: CardKind, 
/**
 * Ignorada enquanto o cartão aponta para uma cena.
 */
status: PlanStatus | null, };

export type CardPlace = { columnId: string, laneId: string | null, index: number, };

export type PlotChange = { id: string, target: PlotTarget, targetId: string, field: string, oldValue: unknown, newValue: unknown, changedAt: string, };

export type PlotTrashItem = { kind: PlotTrashKind, id: string, title: string, 
/**
 * Só nos cartões: o quadro onde eles estavam.
 */
boardName: string | null, deletedAt: string, };

export type ThreadCard = { id: string, title: string, boardId: string, boardName: string, };

export type ThreadUses = { scenes: Array<PlotScene>, cards: Array<ThreadCard>, 
/**
 * Arcos da linha (fora da lixeira), na ordem do autor.
 */
arcs: Array<ArcRef>, };

export type ArcMarkKind = "scene" | "card" | "event";

export type ArcRef = { id: string, name: string, };

export type ArcSummary = { id: string, name: string, description: string, 
/**
 * A ficha de quem o arco conta a trajetória (fora da lixeira)...
 */
entity: PlotEntity | null, 
/**
 * ...ou a linha de enredo. Os dois nulos: o assunto foi apagado de vez.
 */
thread: ThreadRef | null, position: number, 
/**
 * Pontos à vista (a marca deles fora da lixeira).
 */
pointCount: number, createdAt: string, updatedAt: string, };

export type ArcCard = { id: string, title: string, boardId: string, boardName: string, scene: PlotScene | null, };

export type ArcPoint = { id: string, state: string, tension: number, note: string, scene: PlotScene | null, card: ArcCard | null, event: PlotEntity | null, 
/**
 * Segue a ordem do livro (marcado por uma cena, direto ou pelo cartão).
 */
inBookOrder: boolean, createdAt: string, updatedAt: string, };

export type PlotArc = { points: Array<ArcPoint>, id: string, name: string, description: string, 
/**
 * A ficha de quem o arco conta a trajetória (fora da lixeira)...
 */
entity: PlotEntity | null, 
/**
 * ...ou a linha de enredo. Os dois nulos: o assunto foi apagado de vez.
 */
thread: ThreadRef | null, position: number, 
/**
 * Pontos à vista (a marca deles fora da lixeira).
 */
pointCount: number, createdAt: string, updatedAt: string, };

export type ArcFields = { name: string, description: string, entityId: string | null, threadId: string | null, };

export type ArcMark = { kind: ArcMarkKind, id: string, };

export type ArcPointFields = { state: string, tension: number, note: string, mark: ArcMark | null, };
