import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Extension, type Editor } from '@tiptap/react';

import type { SearchQuery } from '@/shared/api';

/** O mesmo limite do núcleo (`domain/search.rs`). */
export const SEARCH_MAX_CHARS = 500;

export interface Range {
  from: number;
  to: number;
}

/** A busca é válida para enviar ao núcleo? */
export function isSearchable(query: SearchQuery): boolean {
  const size = Array.from(query.text).length;
  return size > 0 && size <= SEARCH_MAX_CHARS;
}

function fold(character: string, matchCase: boolean): string {
  if (matchCase) return character;
  const lower = character.toLowerCase();
  return Array.from(lower).length === 1 ? lower : character;
}

/** Caracteres de palavra; por código, como no núcleo (não por grafema). */
const WORD = /[\p{L}\p{N}_]/u;

/**
 * Ocorrências do termo no documento, com as mesmas regras do núcleo: cada
 * parágrafo ou título inteiro, através das marcas; uma quebra de linha
 * separa trechos; sem sobreposição.
 */
export function findMatches(doc: ProseMirrorNode, query: SearchQuery): Range[] {
  if (!isSearchable(query)) return [];
  const needle = Array.from(query.text).map((character) => fold(character, query.matchCase));
  const found: Range[] = [];
  doc.descendants((block, blockPos) => {
    if (!block.isTextblock) return true;
    const chars: { character: string; from: number }[] = [];
    block.forEach((child, offset) => {
      let at = blockPos + 1 + offset;
      if (child.isText) {
        for (const character of child.text ?? '') {
          chars.push({ character, from: at });
          at += character.length;
        }
      } else {
        chars.push({ character: '\n', from: at });
      }
    });
    let start = 0;
    while (start + needle.length <= chars.length) {
      const end = start + needle.length;
      const same = needle.every(
        (want, index) => fold(chars[start + index]?.character ?? '', query.matchCase) === want,
      );
      const before = chars[start - 1]?.character;
      const after = chars[end]?.character;
      const bounded =
        !query.wholeWord ||
        ((before === undefined || !WORD.test(before)) &&
          (after === undefined || !WORD.test(after)));
      const last = chars[end - 1];
      if (same && bounded && last) {
        found.push({ from: chars[start]?.from ?? 0, to: last.from + last.character.length });
        start = end;
      } else {
        start += 1;
      }
    }
    return false;
  });
  return found;
}

interface SearchState {
  query: SearchQuery | null;
  matches: Range[];
  /** Índice da ocorrência em foco. */
  current: number;
  decorations: DecorationSet;
}

interface SearchMeta {
  query?: SearchQuery | null;
  current?: number;
}

const searchKey = new PluginKey<SearchState>('enredo-search');

function build(
  doc: ProseMirrorNode,
  query: SearchQuery | null,
  current: number,
): Omit<SearchState, 'query'> {
  const matches = query ? findMatches(doc, query) : [];
  const index = matches.length === 0 ? 0 : Math.min(Math.max(current, 0), matches.length - 1);
  const decorations = DecorationSet.create(
    doc,
    matches.map((range, position) =>
      Decoration.inline(range.from, range.to, {
        class: position === index ? 'enredo-match is-current' : 'enredo-match',
      }),
    ),
  );
  return { matches, current: index, decorations };
}

/** Destaca as ocorrências da busca no texto aberto. */
export const SearchHighlight = Extension.create({
  name: 'searchHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: (_, state) => ({ query: null, ...build(state.doc, null, 0) }),
          apply: (tr, old) => {
            const meta = tr.getMeta(searchKey) as SearchMeta | undefined;
            if (!meta && !tr.docChanged) return old;
            const query = meta && 'query' in meta ? (meta.query ?? null) : old.query;
            const current = meta?.current ?? old.current;
            return { query, ...build(tr.doc, query, current) };
          },
        },
        props: {
          decorations: (state) => searchKey.getState(state)?.decorations,
        },
      }),
    ];
  },
});

export function searchState(state: EditorState): { matches: Range[]; current: number } {
  const found = searchKey.getState(state);
  return { matches: found?.matches ?? [], current: found?.current ?? 0 };
}

function dispatch(editor: Editor, meta: SearchMeta) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(searchKey, meta));
}

/** Liga a busca (ou desliga, com `null`), começando pela ocorrência após o cursor. */
export function setSearch(editor: Editor, query: SearchQuery | null) {
  if (editor.isDestroyed) return;
  const matches = query ? findMatches(editor.state.doc, query) : [];
  const cursor = editor.state.selection.from;
  const after = matches.findIndex((range) => range.from >= cursor);
  dispatch(editor, { query, current: after === -1 ? 0 : after });
}

/** Vai para a ocorrência `index` (com volta ao início ou ao fim). */
export function goToMatch(editor: Editor, index: number) {
  const { matches } = searchState(editor.state);
  if (matches.length === 0 || editor.isDestroyed) return;
  const current = ((index % matches.length) + matches.length) % matches.length;
  const range = matches[current];
  if (!range) return;
  dispatch(editor, { current });
  editor.chain().setTextSelection(range).scrollIntoView().run();
}

/** Troca a ocorrência em foco e segue para a próxima. */
export function replaceCurrent(editor: Editor, replacement: string) {
  const { matches, current } = searchState(editor.state);
  const range = matches[current];
  if (!range || editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.insertText(replacement, range.from, range.to));
  // A lista se refaz sozinha; a ocorrência seguinte passa a ter o mesmo índice.
  goToMatch(editor, current);
}

/** Troca todas as ocorrências do texto aberto, numa alteração só (Ctrl+Z desfaz). */
export function replaceAll(editor: Editor, replacement: string): number {
  const { matches } = searchState(editor.state);
  if (matches.length === 0 || editor.isDestroyed) return 0;
  const tr = editor.state.tr;
  for (const range of [...matches].reverse()) {
    tr.insertText(replacement, range.from, range.to);
  }
  editor.view.dispatch(tr);
  return matches.length;
}
