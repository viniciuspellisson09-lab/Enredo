import { defaultEdition } from '@/modules/manuscript/publication-defaults';
import type {
  Book,
  BookDetails,
  BookOutline,
  BookReplace,
  BookSearch,
  CommandError,
  Comment,
  DocumentSaved,
  DocumentVersion,
  ManuscriptNode,
  NewComment,
  NewNode,
  NodeDetails,
  NodeKind,
  PublicationEdition,
  PublicationEditionInput,
  SearchQuery,
  StructureProblem,
  TextDocument,
  TrashItem,
  VersionContent,
  VersionKind,
  WritingProgress,
} from '@/shared/api';

/**
 * Livros, estrutura, textos e lixeira em memória, para os testes de
 * interface. Segue as regras visíveis do núcleo (hierarquia, ordem, lixeira,
 * revisão dos textos); as regras de verdade são testadas no próprio núcleo.
 */

interface StoredBook extends Omit<Book, 'partCount' | 'chapterCount' | 'sceneCount' | 'wordCount'> {
  deletedAt: string | null;
}

interface StoredNode extends Omit<ManuscriptNode, 'wordCount'> {
  deletedAt: string | null;
  deletedWith: string | null;
}

interface StoredDocument {
  content: unknown;
  revision: number;
  wordCount: number;
  charCount: number;
  updatedAt: string;
}

/** Conteúdo de editor com um parágrafo por linha de `text`. */
export function textContent(text: string): unknown {
  return {
    type: 'doc',
    content: text
      .split('\n')
      .map((line) =>
        line
          ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
          : { type: 'paragraph' },
      ),
  };
}

const EMPTY_CONTENT = { type: 'doc', content: [{ type: 'paragraph' }] };

/** O texto de cada bloco de um conteúdo de editor, um por linha. */
export function plainText(content: unknown): string {
  const lines: string[] = [];
  const visit = (value: unknown) => {
    if (typeof value !== 'object' || value === null) return;
    const node = value as { type?: string; text?: string; content?: unknown[] };
    if (node.type === 'paragraph' || node.type === 'heading') {
      lines.push(
        (node.content ?? [])
          .map((child) => {
            const inline = child as { type?: string; text?: string };
            return inline.type === 'hardBreak' ? '\n' : (inline.text ?? '');
          })
          .join(''),
      );
      return;
    }
    if (node.type === 'sceneBreak') {
      lines.push('* * *');
      return;
    }
    (node.content ?? []).forEach(visit);
  };
  visit(content);
  return lines.join('\n');
}

function countWords(text: string): number {
  return text.split(/\s+/u).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

/** Livro de exemplo, com a estrutura dada em `nodes`. */
export interface BookSeed {
  id: string;
  title: string;
  subtitle?: string;
  genre?: string;
  archived?: boolean;
  wordGoal?: number;
  /** Arquivo da capa (`<sha256>.<ext>`). */
  cover?: string;
  nodes?: NodeSeed[];
}

export interface NodeSeed {
  id: string;
  kind: NodeKind;
  title: string;
  summary?: string;
  /** Texto já salvo do item, um parágrafo por linha. Só para folhas. */
  text?: string;
  /** Versões já guardadas do texto, da mais antiga para a mais recente. */
  versions?: VersionSeed[];
  children?: NodeSeed[];
}

export interface VersionSeed {
  id: string;
  kind: VersionKind;
  label?: string;
  text: string;
  createdAt: string;
}

interface StoredVersion {
  version: DocumentVersion;
  content: unknown;
}

const fail = (code: CommandError['code'], message: string): never => {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
};

function allowed(kind: NodeKind, parent: NodeKind | null): boolean {
  if (parent === null) return kind !== 'scene';
  return (parent === 'part' && kind === 'chapter') || (parent === 'chapter' && kind === 'scene');
}

export class FakeManuscript {
  private books: StoredBook[] = [];
  private nodes: StoredNode[] = [];
  private documents = new Map<string, StoredDocument>();
  private editions = new Map<string, PublicationEdition>();
  /** Versões de cada texto, da mais antiga para a mais recente. */
  private versions = new Map<string, StoredVersion[]>();
  private tampered = new Set<string>();
  private created = 0;
  /** Palavras escritas hoje, pela diferença de cada salvamento. */
  wordsToday = 0;
  dailyGoal: number | null = null;
  /** O que o seletor de imagens devolve, já guardado (`null`: cancelado). */
  chosenImage: string | null = null;
  /** Problemas que a verificação de estrutura deve devolver. */
  structureProblems: StructureProblem[] = [];

  private readonly now: string;

  constructor(now: string, seeds: BookSeed[] = []) {
    this.now = now;
    seeds.forEach((seed, position) => {
      this.books.push({
        id: seed.id,
        title: seed.title,
        subtitle: seed.subtitle ?? '',
        genre: seed.genre ?? '',
        description: '',
        wordGoal: seed.wordGoal ?? null,
        cover: seed.cover ?? null,
        position,
        archivedAt: seed.archived ? '2026-11-25T10:00:00Z' : null,
        createdAt: '2026-11-02T14:30:00Z',
        updatedAt: '2026-11-02T14:30:00Z',
        deletedAt: null,
      });
      const add = (items: NodeSeed[], parentId: string | null) => {
        items.forEach((item, index) => {
          this.nodes.push({
            id: item.id,
            bookId: seed.id,
            parentId,
            kind: item.kind,
            title: item.title,
            summary: item.summary ?? '',
            position: index,
            createdAt: '2026-11-02T14:30:00Z',
            updatedAt: '2026-11-02T14:30:00Z',
            deletedAt: null,
            deletedWith: null,
          });
          // Com versões guardadas, o texto atual vem depois de todas elas.
          const history = item.versions ?? [];
          if (item.text !== undefined) {
            this.documents.set(
              item.id,
              this.toStored(textContent(item.text), history.length + 1, '2026-11-20T09:15:00Z'),
            );
          }
          history.forEach((version, index) => {
            this.pushVersion(item.id, {
              id: version.id,
              kind: version.kind,
              label: version.label ?? '',
              content: textContent(version.text),
              revision: index + 1,
              createdAt: version.createdAt,
            });
          });
          add(item.children ?? [], item.id);
        });
      };
      add(seed.nodes ?? [], null);
    });
  }

  private nextId(prefix: string): string {
    this.created += 1;
    return `${prefix}-novo-${String(this.created)}`;
  }

  private liveBooks(): StoredBook[] {
    return this.books
      .filter((book) => book.deletedAt === null)
      .sort((left, right) => left.position - right.position);
  }

  private toBook(book: StoredBook): Book {
    const count = (kind: NodeKind) =>
      this.nodes.filter(
        (node) => node.bookId === book.id && node.deletedAt === null && node.kind === kind,
      ).length;
    return {
      id: book.id,
      title: book.title,
      subtitle: book.subtitle,
      genre: book.genre,
      description: book.description,
      wordGoal: book.wordGoal,
      cover: book.cover,
      position: book.position,
      archivedAt: book.archivedAt,
      createdAt: book.createdAt,
      updatedAt: book.updatedAt,
      partCount: count('part'),
      chapterCount: count('chapter'),
      sceneCount: count('scene'),
      wordCount: this.nodes
        .filter((node) => node.bookId === book.id && node.deletedAt === null)
        .reduce((total, node) => total + (this.documents.get(node.id)?.wordCount ?? 0), 0),
    };
  }

  private liveBook(id: string): StoredBook {
    return (
      this.books.find((book) => book.id === id && book.deletedAt === null) ??
      fail('NOT_FOUND', `book \`${id}\` was not found`)
    );
  }

  private liveNode(id: string): StoredNode {
    return (
      this.nodes.find((node) => node.id === id && node.deletedAt === null) ??
      fail('NOT_FOUND', `manuscript node \`${id}\` was not found`)
    );
  }

  private siblings(bookId: string, parentId: string | null): StoredNode[] {
    return this.nodes
      .filter(
        (node) => node.bookId === bookId && node.parentId === parentId && node.deletedAt === null,
      )
      .sort((left, right) => left.position - right.position);
  }

  private renumber(items: { position: number }[]): void {
    items.forEach((item, index) => {
      item.position = index;
    });
  }

  private checkPlacement(bookId: string, kind: NodeKind, parentId: string | null): void {
    const parent = parentId === null ? null : this.liveNode(parentId);
    if (parent && parent.bookId !== bookId) {
      fail('VALIDATION', 'invalid value for `parentId`: the parent belongs to another book');
    }
    if (!allowed(kind, parent?.kind ?? null)) {
      fail('VALIDATION', 'invalid value for `parentId`: not allowed there');
    }
  }

  private subtree(rootId: string): StoredNode[] {
    const result: StoredNode[] = [];
    const visit = (id: string) => {
      for (const node of this.nodes.filter((candidate) => candidate.parentId === id)) {
        result.push(node);
        visit(node.id);
      }
    };
    visit(rootId);
    return result;
  }

  private visible(node: StoredNode): ManuscriptNode {
    return {
      id: node.id,
      bookId: node.bookId,
      parentId: node.parentId,
      kind: node.kind,
      title: node.title,
      summary: node.summary,
      position: node.position,
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
      wordCount: this.documents.get(node.id)?.wordCount ?? 0,
    };
  }

  private toStored(content: unknown, revision: number, updatedAt: string): StoredDocument {
    const text = plainText(content);
    return {
      content,
      revision,
      wordCount: text.split('\n').reduce((total, line) => total + countWords(line), 0),
      charCount: Array.from(text.replaceAll('\n', '')).length,
      updatedAt,
    };
  }

  // ------------------------------------------------------------------ livros

  listBooks(): Book[] {
    return this.liveBooks().map((book) => this.toBook(book));
  }

  createBook(details: BookDetails): Book {
    const book: StoredBook = {
      id: this.nextId('livro'),
      title: details.title.trim(),
      subtitle: details.subtitle.trim(),
      genre: details.genre.trim(),
      description: details.description.trim(),
      wordGoal: details.wordGoal,
      cover: null,
      position: this.liveBooks().length,
      archivedAt: null,
      createdAt: this.now,
      updatedAt: this.now,
      deletedAt: null,
    };
    this.books.push(book);
    return this.toBook(book);
  }

  setBookCover(id: string, cover: string | null): Book {
    const book = this.liveBook(id);
    book.cover = cover;
    book.updatedAt = this.now;
    return this.toBook(book);
  }

  updateBook(id: string, details: BookDetails): Book {
    const book = this.liveBook(id);
    book.title = details.title.trim();
    book.subtitle = details.subtitle.trim();
    book.genre = details.genre.trim();
    book.description = details.description.trim();
    book.wordGoal = details.wordGoal;
    book.updatedAt = this.now;
    return this.toBook(book);
  }

  setBookArchived(id: string, archived: boolean): Book {
    const book = this.liveBook(id);
    book.archivedAt = archived ? this.now : null;
    return this.toBook(book);
  }

  moveBook(id: string, index: number): Book[] {
    const book = this.liveBook(id);
    const order = this.liveBooks().filter((other) => other.id !== id);
    order.splice(Math.min(index, order.length), 0, book);
    this.renumber(order);
    return this.listBooks();
  }

  deleteBook(id: string): null {
    const book = this.liveBook(id);
    book.deletedAt = this.now;
    for (const node of this.nodes) {
      if (node.bookId === id && node.deletedAt === null) {
        node.deletedAt = this.now;
        node.deletedWith = id;
      }
    }
    this.renumber(this.liveBooks());
    return null;
  }

  /** Capítulos e cenas vivos, na ordem dos livros, com o texto salvo (busca e cenas). */
  readable(): { node: ManuscriptNode; bookTitle: string; text: string }[] {
    return this.liveBooks().flatMap((book) =>
      this.outline(book.id).nodes.map((node) => ({
        node,
        bookTitle: book.title,
        text: plainText(this.documents.get(node.id)?.content ?? EMPTY_CONTENT),
      })),
    );
  }

  // --------------------------------------------------------------- estrutura

  outline(bookId: string): BookOutline {
    const book = this.liveBook(bookId);
    const ordered: ManuscriptNode[] = [];
    const visit = (parentId: string | null) => {
      for (const node of this.siblings(bookId, parentId)) {
        ordered.push(this.visible(node));
        visit(node.id);
      }
    };
    visit(null);
    return { book: this.toBook(book), nodes: ordered };
  }

  createNode(bookId: string, input: NewNode): ManuscriptNode {
    this.liveBook(bookId);
    this.checkPlacement(bookId, input.kind, input.parentId);
    const node: StoredNode = {
      id: this.nextId(input.kind),
      bookId,
      parentId: input.parentId,
      kind: input.kind,
      title: input.title.trim(),
      summary: '',
      position: this.siblings(bookId, input.parentId).length,
      createdAt: this.now,
      updatedAt: this.now,
      deletedAt: null,
      deletedWith: null,
    };
    const inherited = input.parentId === null ? undefined : this.documents.get(input.parentId);
    if (input.kind === 'scene' && input.parentId !== null && node.position === 0 && inherited) {
      this.documents.delete(input.parentId);
      this.documents.set(node.id, inherited);
    }
    this.nodes.push(node);
    return this.visible(node);
  }

  updateNode(id: string, details: NodeDetails): ManuscriptNode {
    const node = this.liveNode(id);
    node.title = details.title.trim();
    node.summary = details.summary.trim();
    node.updatedAt = this.now;
    return this.visible(node);
  }

  moveNode(id: string, parentId: string | null, index: number): ManuscriptNode {
    const node = this.liveNode(id);
    if (parentId === id) fail('VALIDATION', 'invalid value for `parentId`: inside itself');
    this.checkPlacement(node.bookId, node.kind, parentId);
    const from = node.parentId;
    node.parentId = parentId;
    if (from !== parentId) this.renumber(this.siblings(node.bookId, from));
    const order = this.siblings(node.bookId, parentId).filter((other) => other.id !== id);
    order.splice(Math.min(index, order.length), 0, node);
    this.renumber(order);
    return this.visible(node);
  }

  deleteNode(id: string): null {
    const node = this.liveNode(id);
    for (const item of [node, ...this.subtree(id)]) {
      if (item.deletedAt === null) {
        item.deletedAt = this.now;
        item.deletedWith = id;
      }
    }
    this.renumber(this.siblings(node.bookId, node.parentId));
    return null;
  }

  // ----------------------------------------------------------------- lixeira

  trash(): TrashItem[] {
    const books: TrashItem[] = this.books
      .filter((book) => book.deletedAt !== null)
      .map((book) => ({
        id: book.id,
        kind: 'book',
        title: book.title,
        deletedAt: book.deletedAt ?? '',
        bookId: book.id,
        bookTitle: book.title,
        parentTitle: null,
        descendantCount: this.nodes.filter((node) => node.deletedWith === book.id).length,
        restorable: true,
      }));
    const nodes: TrashItem[] = this.nodes
      .filter((node) => node.deletedWith === node.id)
      .map((node) => {
        const book = this.books.find((candidate) => candidate.id === node.bookId);
        const parent = this.nodes.find((candidate) => candidate.id === node.parentId);
        return {
          id: node.id,
          kind: node.kind,
          title: node.title,
          deletedAt: node.deletedAt ?? '',
          bookId: node.bookId,
          bookTitle: book?.title ?? '',
          parentTitle: parent?.title ?? null,
          descendantCount: this.nodes.filter((other) => other.deletedWith === node.id).length - 1,
          restorable: book?.deletedAt === null && (parent?.deletedAt ?? null) === null,
        };
      });
    return [...books, ...nodes];
  }

  restore(id: string): null {
    const book = this.books.find((candidate) => candidate.id === id);
    if (book) {
      if (book.deletedAt === null) fail('VALIDATION', 'invalid value for `id`: not in the trash');
      book.position = this.liveBooks().length;
      book.deletedAt = null;
    } else {
      const node =
        this.nodes.find((candidate) => candidate.id === id) ??
        fail('NOT_FOUND', `trash item \`${id}\` was not found`);
      if (node.deletedWith !== id) fail('VALIDATION', 'invalid value for `id`: not in the trash');
      const parent = this.nodes.find((candidate) => candidate.id === node.parentId);
      const bookOfNode = this.books.find((candidate) => candidate.id === node.bookId);
      if (bookOfNode?.deletedAt !== null || (parent && parent.deletedAt !== null)) {
        fail('VALIDATION', 'invalid value for `id`: the place the item came from is in the trash');
      }
      const order = this.siblings(node.bookId, node.parentId);
      order.splice(Math.min(node.position, order.length), 0, node);
      this.renumber(order);
    }
    for (const node of this.nodes) {
      if (node.deletedWith === id) {
        node.deletedAt = null;
        node.deletedWith = null;
      }
    }
    return null;
  }

  purge(id: string): null {
    const book = this.books.find((candidate) => candidate.id === id);
    if (book) {
      if (book.deletedAt === null) fail('VALIDATION', 'invalid value for `id`: not in the trash');
      this.nodes = this.nodes.filter((node) => node.bookId !== id);
      this.books = this.books.filter((candidate) => candidate.id !== id);
      return null;
    }
    const node =
      this.nodes.find((candidate) => candidate.id === id) ??
      fail('NOT_FOUND', `trash item \`${id}\` was not found`);
    if (node.deletedWith !== id) fail('VALIDATION', 'invalid value for `id`: not in the trash');
    const gone = new Set([id, ...this.subtree(id).map((item) => item.id)]);
    this.nodes = this.nodes.filter((candidate) => !gone.has(candidate.id));
    return null;
  }

  emptyTrash(): number {
    const count = this.trash().length;
    const goneBooks = new Set(
      this.books.filter((book) => book.deletedAt !== null).map((book) => book.id),
    );
    this.nodes = this.nodes.filter(
      (node) => node.deletedAt === null && !goneBooks.has(node.bookId),
    );
    this.books = this.books.filter((book) => book.deletedAt === null);
    return count;
  }

  // ------------------------------------------------------------------ textos

  private textHolder(nodeId: string): StoredNode {
    const node = this.liveNode(nodeId);
    if (node.kind === 'part' || this.siblings(node.bookId, node.id).length > 0) {
      fail('VALIDATION', 'invalid value for `nodeId`: the item has no text of its own');
    }
    return node;
  }

  getDocument(nodeId: string): TextDocument {
    this.textHolder(nodeId);
    const stored = this.documents.get(nodeId);
    return {
      nodeId,
      content: structuredClone(stored?.content ?? EMPTY_CONTENT),
      schemaVersion: 1,
      revision: stored?.revision ?? 0,
      wordCount: stored?.wordCount ?? 0,
      charCount: stored?.charCount ?? 0,
      updatedAt: stored?.updatedAt ?? null,
      intact: !this.tampered.has(nodeId),
    };
  }

  saveDocument(nodeId: string, baseRevision: number, content: unknown): DocumentSaved {
    this.textHolder(nodeId);
    const current = this.documents.get(nodeId)?.revision ?? 0;
    if (current !== baseRevision) {
      fail(
        'CONFLICT',
        `document \`${nodeId}\` is at revision ${String(current)}, but the change was based on revision ${String(baseRevision)}`,
      );
    }
    const stored = this.toStored(structuredClone(content), current + 1, this.now);
    this.wordsToday += stored.wordCount - (this.documents.get(nodeId)?.wordCount ?? 0);
    this.documents.set(nodeId, stored);
    this.tampered.delete(nodeId);
    // Simplificação do núcleo: só o primeiro salvamento cria uma versão
    // automática (no núcleo, uma a cada 10 minutos de edição).
    if (!this.versions.has(nodeId)) this.snapshot(nodeId, 'auto', '');
    return {
      nodeId,
      revision: stored.revision,
      wordCount: stored.wordCount,
      charCount: stored.charCount,
      updatedAt: stored.updatedAt,
      wordsToday: this.wordsToday,
    };
  }

  writingProgress(): WritingProgress {
    return { day: this.now.slice(0, 10), wordsToday: this.wordsToday, dailyGoal: this.dailyGoal };
  }

  setDailyGoal(goal: number | null): WritingProgress {
    if (goal !== null && (goal < 1 || goal > 100_000))
      fail('VALIDATION', 'dailyGoal: out of range');
    this.dailyGoal = goal;
    return this.writingProgress();
  }

  /** Comentários e notas, na ordem de criação. */
  comments: Comment[] = [];

  listComments(nodeId: string): Comment[] {
    return this.comments
      .filter((comment) => comment.nodeId === nodeId)
      .map((comment) => ({ ...comment }));
  }

  createComment(nodeId: string, input: NewComment): Comment {
    const body = input.body.trim();
    if (!body) fail('VALIDATION', 'body: a comment needs some text');
    const comment: Comment = {
      id: this.nextId('comentario'),
      nodeId,
      kind: input.kind,
      body,
      quote: input.kind === 'comment' ? input.quote.trim() : '',
      resolvedAt: null,
      createdAt: this.now,
      updatedAt: this.now,
    };
    this.comments.push(comment);
    return { ...comment };
  }

  private findComment(id: string): Comment {
    return (
      this.comments.find((comment) => comment.id === id) ??
      fail('NOT_FOUND', `comment \`${id}\` was not found`)
    );
  }

  updateComment(id: string, body: string): Comment {
    const comment = this.findComment(id);
    if (!body.trim()) fail('VALIDATION', 'body: a comment needs some text');
    comment.body = body.trim();
    return { ...comment };
  }

  setCommentResolved(id: string, resolved: boolean): Comment {
    const comment = this.findComment(id);
    comment.resolvedAt = resolved ? (comment.resolvedAt ?? this.now) : null;
    return { ...comment };
  }

  deleteComment(id: string): null {
    this.findComment(id);
    this.comments = this.comments.filter((comment) => comment.id !== id);
    return null;
  }

  // ---------------------------------------------------- localizar no livro

  /** Simplificado: procura em cada trecho de texto, sem atravessar marcas. */
  private searchPattern(query: SearchQuery): RegExp {
    if (!query.text) fail('VALIDATION', 'text: there is nothing to look for');
    const escaped = query.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const source = query.wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped;
    return new RegExp(source, query.matchCase ? 'gu' : 'giu');
  }

  private bookTexts(bookId: string): string[] {
    const nodes = this.outline(bookId).nodes;
    return nodes
      .filter(
        (node) =>
          node.kind === 'scene' ||
          (node.kind === 'chapter' &&
            !nodes.some((other) => other.parentId === node.id && other.kind === 'scene')),
      )
      .map((node) => node.id)
      .filter((id) => this.documents.has(id));
  }

  findInBook(bookId: string, query: SearchQuery): BookSearch {
    const pattern = this.searchPattern(query);
    const result: BookSearch = { texts: [], total: 0 };
    for (const nodeId of this.bookTexts(bookId)) {
      const text = plainText(this.documents.get(nodeId)?.content);
      const found = [...text.matchAll(pattern)];
      if (found.length === 0) continue;
      result.total += found.length;
      result.texts.push({
        nodeId,
        count: found.length,
        snippets: found.slice(0, 3).map((match) => ({
          before: text.slice(Math.max(0, match.index - 20), match.index),
          matched: match[0],
          after: text.slice(match.index + match[0].length, match.index + match[0].length + 20),
        })),
      });
    }
    return result;
  }

  replaceInBook(bookId: string, query: SearchQuery, replacement: string): BookReplace {
    const pattern = this.searchPattern(query);
    const result: BookReplace = { texts: [], total: 0 };
    for (const nodeId of this.bookTexts(bookId)) {
      const current = this.documents.get(nodeId);
      if (!current) continue;
      let replaced = 0;
      const content = structuredClone(current.content);
      const visit = (node: { text?: string; content?: unknown[] }) => {
        if (typeof node.text === 'string') {
          node.text = node.text.replace(pattern, () => {
            replaced += 1;
            return replacement;
          });
        }
        (node.content ?? []).forEach((child) => {
          visit(child as { text?: string; content?: unknown[] });
        });
      };
      visit(content as { content?: unknown[] });
      if (replaced === 0) continue;
      this.snapshot(nodeId, 'beforeReplace', '');
      const stored = this.toStored(content, current.revision + 1, this.now);
      this.documents.set(nodeId, stored);
      result.total += replaced;
      result.texts.push({
        nodeId,
        revision: stored.revision,
        replaced,
        wordCount: stored.wordCount,
        charCount: stored.charCount,
      });
    }
    return result;
  }

  /** O conteúdo gravado de um item, no formato do editor. */
  storedContent(nodeId: string): unknown {
    return this.documents.get(nodeId)?.content;
  }

  /** O texto gravado de um item, como texto simples (para conferir nos testes). */
  storedText(nodeId: string): string | undefined {
    const stored = this.documents.get(nodeId);
    return stored ? plainText(stored.content) : undefined;
  }

  /** Simula outra gravação do mesmo texto, feita fora desta tela. */
  saveElsewhere(nodeId: string, text: string): void {
    const current = this.documents.get(nodeId)?.revision ?? 0;
    this.documents.set(nodeId, this.toStored(textContent(text), current + 1, this.now));
  }

  /** Simula um texto alterado por fora do aplicativo. */
  markTampered(nodeId: string): void {
    this.tampered.add(nodeId);
  }

  // ----------------------------------------------------------------- versões

  private pushVersion(
    nodeId: string,
    entry: {
      id: string;
      kind: VersionKind;
      label: string;
      content: unknown;
      revision: number;
      createdAt: string;
    },
  ): DocumentVersion {
    const text = plainText(entry.content);
    const version: DocumentVersion = {
      id: entry.id,
      revision: entry.revision,
      kind: entry.kind,
      label: entry.label,
      wordCount: text.split('\n').reduce((total, line) => total + countWords(line), 0),
      charCount: Array.from(text.replaceAll('\n', '')).length,
      createdAt: entry.createdAt,
    };
    const list = this.versions.get(nodeId) ?? [];
    list.push({ version, content: structuredClone(entry.content) });
    this.versions.set(nodeId, list);
    return { ...version };
  }

  /** Guarda o texto atual de um item como versão. */
  private snapshot(nodeId: string, kind: VersionKind, label: string): DocumentVersion {
    const stored =
      this.documents.get(nodeId) ??
      fail('VALIDATION', 'invalid value for `nodeId`: the text was never saved');
    return this.pushVersion(nodeId, {
      id: this.nextId('versao'),
      kind,
      label,
      content: stored.content,
      revision: stored.revision,
      createdAt: this.now,
    });
  }

  listVersions(nodeId: string): DocumentVersion[] {
    return [...(this.versions.get(nodeId) ?? [])].reverse().map((entry) => ({ ...entry.version }));
  }

  private findVersion(versionId: string): { nodeId: string; entry: StoredVersion } {
    for (const [nodeId, list] of this.versions) {
      const entry = list.find((candidate) => candidate.version.id === versionId);
      if (entry) return { nodeId, entry };
    }
    return fail('NOT_FOUND', `version \`${versionId}\` was not found`);
  }

  getVersion(versionId: string): VersionContent {
    const { entry } = this.findVersion(versionId);
    return { version: { ...entry.version }, content: structuredClone(entry.content) };
  }

  createVersion(nodeId: string, label: string): DocumentVersion {
    const trimmed = label.trim();
    if (!trimmed) fail('VALIDATION', 'invalid value for `label`: must not be empty');
    this.textHolder(nodeId);
    return this.snapshot(nodeId, 'manual', trimmed);
  }

  restoreVersion(nodeId: string, versionId: string, baseRevision: number): TextDocument {
    this.textHolder(nodeId);
    const current =
      this.documents.get(nodeId) ?? fail('NOT_FOUND', `version \`${versionId}\` was not found`);
    if (current.revision !== baseRevision) {
      fail(
        'CONFLICT',
        `document \`${nodeId}\` is at revision ${String(current.revision)}, but the change was based on revision ${String(baseRevision)}`,
      );
    }
    const found = this.findVersion(versionId);
    if (found.nodeId !== nodeId) fail('NOT_FOUND', `version \`${versionId}\` was not found`);
    this.snapshot(nodeId, 'beforeRestore', '');
    this.documents.set(
      nodeId,
      this.toStored(structuredClone(found.entry.content), current.revision + 1, this.now),
    );
    this.tampered.delete(nodeId);
    return this.getDocument(nodeId);
  }

  /** Ao fechar um texto alterado desde a última versão, o núcleo guarda uma versão. */
  closeDocument(nodeId: string): null {
    const stored = this.documents.get(nodeId);
    const latest = this.versions.get(nodeId)?.at(-1);
    if (stored && latest?.version.revision !== stored.revision) this.snapshot(nodeId, 'auto', '');
    return null;
  }

  /** Atende um comando de conteúdo; `undefined` se o comando não é daqui. */
  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'books_list':
        return this.listBooks();
      case 'books_create':
        return this.createBook(args.details as BookDetails);
      case 'books_update':
        return this.updateBook(text('id'), args.details as BookDetails);
      case 'books_set_archived':
        return this.setBookArchived(text('id'), args.archived as boolean);
      case 'books_move':
        return this.moveBook(text('id'), args.index as number);
      case 'books_delete':
        return this.deleteBook(text('id'));
      case 'book_cover_choose':
        return this.chosenImage === null
          ? null
          : this.setBookCover(text('bookId'), this.chosenImage);
      case 'book_cover_remove':
        return this.setBookCover(text('bookId'), null);
      case 'manuscript_outline':
        return this.outline(text('bookId'));
      case 'publication_edition_get': {
        const book = this.liveBook(text('bookId'));
        const existing = this.editions.get(book.id);
        return structuredClone(existing ?? defaultEdition(book.id));
      }
      case 'publication_edition_save': {
        const book = this.liveBook(text('bookId'));
        const input = args.edition as PublicationEditionInput;
        const saved: PublicationEdition = {
          bookId: book.id,
          schemaVersion: 1,
          ...structuredClone(input),
          author: input.author.trim(),
        };
        this.editions.set(book.id, saved);
        return structuredClone(saved);
      }
      case 'manuscript_create_node':
        return this.createNode(text('bookId'), args.node as NewNode);
      case 'manuscript_update_node':
        return this.updateNode(text('id'), args.details as NodeDetails);
      case 'manuscript_move_node':
        return this.moveNode(text('id'), args.parentId as string | null, args.index as number);
      case 'manuscript_delete_node':
        return this.deleteNode(text('id'));
      case 'trash_list':
        return this.trash();
      case 'trash_restore':
        return this.restore(text('id'));
      case 'trash_purge':
        return this.purge(text('id'));
      case 'trash_empty':
        return this.emptyTrash();
      case 'project_check_structure':
        return this.structureProblems;
      case 'writing_progress_get':
        return this.writingProgress();
      case 'writing_set_daily_goal':
        return this.setDailyGoal(args.goal as number | null);
      case 'book_find':
        return this.findInBook(text('bookId'), args.query as SearchQuery);
      case 'book_replace':
        return this.replaceInBook(text('bookId'), args.query as SearchQuery, text('replacement'));
      case 'comments_list':
        return this.listComments(text('nodeId'));
      case 'comment_create':
        return this.createComment(text('nodeId'), args.comment as NewComment);
      case 'comment_update':
        return this.updateComment(text('id'), text('body'));
      case 'comment_set_resolved':
        return this.setCommentResolved(text('id'), args.resolved as boolean);
      case 'comment_delete':
        return this.deleteComment(text('id'));
      case 'document_get':
        return this.getDocument(text('nodeId'));
      case 'document_save':
        return this.saveDocument(text('nodeId'), args.baseRevision as number, args.content);
      case 'document_close':
        return this.closeDocument(text('nodeId'));
      case 'versions_list':
        return this.listVersions(text('nodeId'));
      case 'version_get':
        return this.getVersion(text('versionId'));
      case 'version_create':
        return this.createVersion(text('nodeId'), text('label'));
      case 'version_restore':
        return this.restoreVersion(text('nodeId'), text('versionId'), args.baseRevision as number);
      default:
        return undefined;
    }
  }
}
