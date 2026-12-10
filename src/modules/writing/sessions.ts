import { useEffect } from 'react';

import { onCloseRequested } from '@/shared/api';

import type { SaveController } from './save-controller';

/**
 * Textos abertos com salvamento automático. Um texto continua aqui depois que
 * o editor sai da tela, até o último salvamento dele terminar.
 */
const sessions = new Set<SaveController>();

export function registerSession(controller: SaveController): () => void {
  sessions.add(controller);
  return () => {
    sessions.delete(controller);
  };
}

/** Salva tudo o que estiver pendente e espera terminar. Não rejeita. */
export async function flushAllSessions(): Promise<void> {
  await Promise.all([...sessions].map((controller) => controller.flush()));
}

/** Algum texto aberto ainda tem alterações que não estão gravadas. */
export function hasUnsavedSessions(): boolean {
  return [...sessions].some((controller) => controller.hasUnsavedChanges());
}

/**
 * Salva os textos quando a janela perde o foco e antes de ela fechar. Montado
 * uma vez, no contorno do aplicativo.
 */
export function useSaveOnExit(): void {
  useEffect(() => {
    const onBlur = () => {
      void flushAllSessions();
    };
    window.addEventListener('blur', onBlur);
    const unregister = onCloseRequested(flushAllSessions);
    return () => {
      window.removeEventListener('blur', onBlur);
      unregister();
    };
  }, []);
}
