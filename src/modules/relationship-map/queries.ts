import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type MapQuery, type SavedMap } from '@/shared/api';

/** O mapa muda com qualquer ficha ou relação: relido sempre que a tela abre. */
export function useRelationshipGraph(projectId: string, query: MapQuery | null) {
  return useQuery({
    queryKey: queryKeys.relationshipGraph(projectId, query ?? emptyQuery),
    queryFn: () => commands.relationshipGraph(projectId, query ?? emptyQuery),
    enabled: query !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    placeholderData: keepPreviousData,
  });
}

const emptyQuery: MapQuery = {
  centerId: null,
  distance: 2,
  categoryIds: [],
  typeIds: [],
  untilNodeId: null,
};

export function useSavedMaps(projectId: string) {
  return useQuery({
    queryKey: queryKeys.relationshipMaps(projectId),
    queryFn: () => commands.relationshipMapsList(projectId),
  });
}

export function useSavedMap(projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.relationshipMap(projectId, id ?? ''),
    queryFn: () => commands.relationshipMapGet(projectId, id ?? ''),
    enabled: id !== undefined,
  });
}

/** Mudança num mapa salvo: o mapa devolvido entra no cache na hora. */
export function useSavedMapMutation<TInput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<SavedMap>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (map) => {
      queryClient.setQueryData(queryKeys.relationshipMap(projectId, map.id), map);
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.relationshipMaps(projectId),
        exact: true,
      }),
  });
}

export function useDeleteSavedMap(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => commands.relationshipMapDelete(projectId, id),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.relationshipMaps(projectId) }),
  });
}
