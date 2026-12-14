import { useQuery } from '@tanstack/react-query';

import { commands, queryKeys } from '@/shared/api';

/** Fichas ligadas a um capítulo ou cena e as citadas no texto salvo. */
export function useSceneCast(projectId: string, nodeId: string) {
  return useQuery({
    queryKey: queryKeys.sceneCast(projectId, nodeId),
    queryFn: () => commands.sceneCast(projectId, nodeId),
  });
}
