import { useQuery, type QueryClient } from '@tanstack/react-query';

import { commands, queryKeys } from '@/shared/api';

import { flushAllSessions } from './sessions';

/**
 * Texto de um item, sempre lido de novo do núcleo ao abrir: o editor nunca
 * começa de uma cópia guardada na memória da tela.
 */
export function useDocument(projectId: string, nodeId: string) {
  return useQuery({
    queryKey: queryKeys.document(projectId, nodeId),
    // Um texto que acabou de sair da tela pode estar terminando de salvar:
    // ler antes disso traria uma revisão antiga.
    queryFn: async () => {
      await flushAllSessions();
      return commands.documentGet(projectId, nodeId);
    },
    gcTime: 0,
    staleTime: Infinity,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Contagens de livros e estruturas mudam a cada salvamento. */
export function refreshCounts(queryClient: QueryClient, projectId: string): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.books(projectId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.outlines(projectId) });
}
