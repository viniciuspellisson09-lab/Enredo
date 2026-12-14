/**
 * Busca no projeto e participação nas cenas, simuladas (etapa 2.7).
 *
 * Fica fora de `FakeSheets` e `FakeManuscript` porque precisa dos dois: o
 * texto salvo das cenas e as fichas vivas. A busca é uma simplificação da
 * real (procura a expressão inteira, sem índice), mas segue as mesmas regras
 * visíveis: sem acento, sem diferença de maiúsculas, nada da lixeira.
 */
import type {
  Appearance,
  CommandError,
  EntitySummary,
  SceneCast,
  SearchHit,
  SnippetPart,
} from '@/shared/api';

import type { FakeManuscript } from './fake-manuscript';
import type { FakePlot } from './fake-plot';
import type { FakeSheets } from './fake-sheets';

const fail = (code: CommandError['code'], message: string): never => {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
};

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Um nome aparece no texto como palavra inteira, sem olhar acentos. */
function mentions(text: string, name: string): boolean {
  const needle = fold(name).trim();
  if (needle === '') return false;
  const haystack = fold(text);
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    const before = haystack.charAt(from - 1);
    const after = haystack.charAt(from + needle.length);
    const isWord = (char: string) => /[\p{L}\p{N}]/u.test(char);
    if (!isWord(before) && !isWord(after)) return true;
    from = haystack.indexOf(needle, from + 1);
  }
  return false;
}

function snippet(text: string, query: string): SnippetPart[] | null {
  // `fold` mantém o tamanho do texto em português (só tira marcas combinantes).
  const at = fold(text).indexOf(fold(query));
  if (at === -1) return null;
  const end = at + query.length;
  const parts: SnippetPart[] = [];
  if (at > 0) parts.push({ text: text.slice(Math.max(0, at - 40), at), hit: false });
  parts.push({ text: text.slice(at, end), hit: true });
  if (end < text.length) parts.push({ text: text.slice(end, end + 60), hit: false });
  return parts;
}

export class FakeSearch {
  /** Ligações cena → fichas, na ordem em que foram feitas. */
  links = new Map<string, string[]>();

  private readonly manuscript: FakeManuscript;
  private readonly sheets: FakeSheets;

  private readonly plot: FakePlot;

  constructor(manuscript: FakeManuscript, sheets: FakeSheets, plot: FakePlot) {
    this.plot = plot;
    this.manuscript = manuscript;
    this.sheets = sheets;
  }

  private search(query: string): SearchHit[] {
    const words = query.trim();
    if (words === '') return [];
    const hits: SearchHit[] = [];
    for (const { node, bookTitle, text } of this.manuscript.readable()) {
      const parts = snippet(`${node.title}\n${node.summary}\n${text}`, words);
      if (parts === null) continue;
      hits.push({
        kind: 'node',
        title: node.title,
        context: bookTitle,
        snippet: parts,
        target: { kind: 'node', bookId: node.bookId, nodeId: node.id, nodeKind: node.kind },
      });
    }
    for (const { summary, category, text } of this.sheets.searchable()) {
      const parts = snippet([summary.name, ...summary.aliases, text].join('\n'), words);
      if (parts === null) continue;
      hits.push({
        kind: 'entity',
        title: summary.name,
        context: category.name,
        snippet: parts,
        target: {
          kind: 'entity',
          entityId: summary.id,
          categoryId: category.id,
          group: category.group,
        },
      });
    }
    for (const { id, fields, deletedAt } of this.plot.threads) {
      if (deletedAt !== null) continue;
      const parts = snippet([fields.name, fields.description].join('\n'), words);
      if (parts)
        hits.push({
          kind: 'thread',
          title: fields.name,
          context: '',
          snippet: parts,
          target: { kind: 'thread', threadId: id },
        });
    }
    for (const card of this.plot.boards.searchable()) {
      const parts = snippet([card.title, card.summary].join('\n'), words);
      if (parts)
        hits.push({
          kind: 'card',
          title: card.title,
          context: card.boardName,
          snippet: parts,
          target: { kind: 'card', boardId: card.boardId, cardId: card.id },
        });
    }
    return hits.slice(0, 50);
  }

  private node(nodeId: string) {
    return (
      this.manuscript.readable().find((entry) => entry.node.id === nodeId) ??
      fail('NOT_FOUND', `manuscript node \`${nodeId}\` was not found`)
    );
  }

  private entities(): EntitySummary[] {
    return this.sheets.searchable().map((entry) => entry.summary);
  }

  private cast(nodeId: string): SceneCast {
    const { text } = this.node(nodeId);
    const live = this.entities();
    const linkedIds = this.links.get(nodeId) ?? [];
    const linked = live
      .filter((entity) => linkedIds.includes(entity.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const suggested = live.filter(
      (entity) =>
        !linkedIds.includes(entity.id) &&
        [entity.name, ...entity.aliases].some((name) => mentions(text, name)),
    );
    const cards = this.plot.boards
      .searchable()
      .filter((card) => card.nodeId === nodeId)
      .map(({ id, title, boardId, boardName }) => ({ id, title, boardId, boardName }));
    return { nodeId, linked, suggested, cards };
  }

  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'project_search':
        return this.search(text('query'));
      case 'scene_cast':
        return this.cast(text('nodeId'));
      case 'scene_link': {
        this.node(text('nodeId'));
        if (!this.entities().some((entity) => entity.id === text('entityId'))) {
          fail('NOT_FOUND', `entity \`${text('entityId')}\` was not found`);
        }
        const current = this.links.get(text('nodeId')) ?? [];
        if (!current.includes(text('entityId'))) current.push(text('entityId'));
        this.links.set(text('nodeId'), current);
        return this.cast(text('nodeId'));
      }
      case 'scene_unlink': {
        const current = this.links.get(text('nodeId')) ?? [];
        this.links.set(
          text('nodeId'),
          current.filter((id) => id !== text('entityId')),
        );
        return this.cast(text('nodeId'));
      }
      case 'entity_appearances': {
        if (!this.entities().some((entity) => entity.id === text('id'))) {
          fail('NOT_FOUND', `entity \`${text('id')}\` was not found`);
        }
        return this.manuscript
          .readable()
          .filter(({ node }) => (this.links.get(node.id) ?? []).includes(text('id')))
          .map(({ node, bookTitle }): Appearance => ({
            nodeId: node.id,
            nodeKind: node.kind,
            title: node.title,
            bookId: node.bookId,
            bookTitle,
          }));
      }
      default:
        return undefined;
    }
  }
}
