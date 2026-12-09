import { QueryClient } from '@tanstack/react-query';

/**
 * Os dados vêm de um processo local, não de uma rede: repetir uma chamada que
 * falhou não ajuda, e refazer consultas ao focar a janela só gera trabalho.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { retry: false },
    },
  });
}
