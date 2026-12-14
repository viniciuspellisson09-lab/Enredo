import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type EntityRelationship, type RelationshipType } from '@/shared/api';

export function useRelationshipTypes(projectId: string) {
  return useQuery({
    queryKey: queryKeys.relationshipTypes(projectId),
    queryFn: () => commands.relationshipTypesList(projectId),
  });
}

export function useEntityRelationships(projectId: string, entityId: string) {
  return useQuery({
    queryKey: queryKeys.relationships(projectId, entityId),
    queryFn: () => commands.entityRelationships(projectId, entityId),
  });
}

/** Marcos dependem do manuscrito também: relidos sempre que o editor de pontos abre. */
export function useRelationshipAnchors(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.relationshipAnchors(projectId),
    queryFn: () => commands.relationshipAnchors(projectId),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

/**
 * Mudança numa relação pedida da ficha `entityId`: a lista devolvida entra
 * no cache dela; a ficha do outro lado e as contagens dos tipos são relidas.
 */
export function useRelationshipMutation<TInput>(
  projectId: string,
  entityId: string,
  mutationFn: (input: TInput) => Promise<EntityRelationship[]>,
) {
  const queryClient = useQueryClient();
  const own = queryKeys.relationships(projectId, entityId);
  return useMutation({
    mutationFn,
    onSuccess: (list) => {
      queryClient.setQueryData(own, list);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['sheets', projectId, 'relationships'],
          predicate: (query) => query.queryKey[3] !== entityId,
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.relationshipTypes(projectId) }),
      ]);
    },
  });
}

/** A frase da relação lida a partir da ficha aberta. */
export function phraseOf(
  type: RelationshipType | undefined,
  direction: EntityRelationship['direction'],
): string {
  if (!type) return '';
  if (direction === 'incoming' && type.reverseLabel !== null) return type.reverseLabel;
  return type.forwardLabel;
}
