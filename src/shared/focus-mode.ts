import { useSyncExternalStore } from 'react';

/**
 * Modo de concentração: esconde a navegação e os painéis e deixa só o texto.
 * Fica fora do React Query porque é só estado de tela, sem nada no núcleo.
 */
let active = false;
const listeners = new Set<() => void>();

export function setFocusMode(value: boolean): void {
  if (active === value) return;
  active = value;
  for (const listener of listeners) listener();
}

export function isFocusMode(): boolean {
  return active;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFocusMode(): boolean {
  return useSyncExternalStore(subscribe, () => active);
}
