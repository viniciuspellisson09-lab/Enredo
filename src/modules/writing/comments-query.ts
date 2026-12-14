import { useQuery } from '@tanstack/react-query';

import { commands, queryKeys } from '@/shared/api';

/** Comentários e notas de um texto, inclusive resolvidos. */
export function useComments(projectId: string, nodeId: string) {
  return useQuery({
    queryKey: queryKeys.comments(projectId, nodeId),
    queryFn: () => commands.commentsList(projectId, nodeId),
    refetchOnWindowFocus: false,
  });
}
