import { useQuery, useQueryClient } from '@tanstack/react-query';

import { commands } from './client';
import { queryKeys } from './query-keys';

/**
 * Dados da inicialização. A primeira chamada acontece no portão de
 * inicialização; depois disso o resultado fica em cache pela sessão toda.
 */
export function useBootstrap() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.bootstrap,
    queryFn: async () => {
      const info = await commands.appBootstrap();
      // As preferências de aparência já vêm na inicialização: evita uma
      // segunda chamada e garante que o tema esteja disponível de imediato.
      queryClient.setQueryData(queryKeys.appearance, info.appearance);
      return info;
    },
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
