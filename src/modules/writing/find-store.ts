import { useSyncExternalStore } from 'react';

/**
 * Estado da barra de localizar. Fica fora do editor para continuar igual ao
 * passar de um texto a outro (por exemplo, ao abrir um resultado do livro).
 */
export interface FindState {
  open: boolean;
  text: string;
  replacement: string;
  matchCase: boolean;
  wholeWord: boolean;
  /** Onde procurar: no texto aberto ou em todos os textos do livro. */
  scope: 'text' | 'book';
  /** Sobe a cada pedido para pôr o foco no campo de busca. */
  focusRequest: number;
}

const INITIAL: FindState = {
  open: false,
  text: '',
  replacement: '',
  matchCase: false,
  wholeWord: false,
  scope: 'text',
  focusRequest: 0,
};

let state = INITIAL;
const listeners = new Set<() => void>();

export function updateFind(change: Partial<FindState>): void {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

/** Abre a barra (com o texto selecionado, se houver) e põe o foco nela. */
export function openFind(selected = ''): void {
  updateFind({
    open: true,
    focusRequest: state.focusRequest + 1,
    ...(selected ? { text: selected } : {}),
  });
}

export function resetFind(): void {
  updateFind(INITIAL);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFind(): FindState {
  return useSyncExternalStore(subscribe, () => state);
}
