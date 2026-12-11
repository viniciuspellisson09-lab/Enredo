import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type EntitySheet } from '@/shared/api';

export function useCategories(projectId: string) {
  return useQuery({
    queryKey: queryKeys.categories(projectId),
    queryFn: () => commands.categoriesList(projectId),
  });
}

export function useEntities(projectId: string, categoryId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.entities(projectId, categoryId ?? ''),
    queryFn: () => commands.entitiesList(projectId, categoryId ?? ''),
    enabled: categoryId !== undefined,
  });
}

export function useAllEntities(projectId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.allEntities(projectId),
    queryFn: () => commands.entitiesAll(projectId),
    enabled,
  });
}

export function useEntity(projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.entity(projectId, id ?? ''),
    queryFn: () => commands.entityGet(projectId, id ?? ''),
    enabled: id !== undefined,
  });
}

export function useEntityHistory(projectId: string, id: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.entityHistory(projectId, id),
    queryFn: () => commands.entityHistory(projectId, id),
    enabled,
  });
}

export function useEntityTrash(projectId: string) {
  return useQuery({
    queryKey: queryKeys.entityTrash(projectId),
    queryFn: () => commands.entitiesTrash(projectId),
  });
}

/**
 * Toda alteração de ficha devolve a ficha gravada: ela entra direto no
 * cache, e listas, contagens e histórico são lidos de novo do núcleo.
 */
function useSheetMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (result) => {
      if (isSheet(result)) {
        queryClient.setQueryData(queryKeys.entity(projectId, result.id), result);
      }
    },
    // Também depois de um erro: o que a tela mostra pode estar desatualizado.
    onSettled: (result) =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.sheets(projectId),
        // A ficha que acabou de entrar no cache não precisa ser relida.
        predicate: (query) =>
          !(isSheet(result) && query.queryKey[2] === 'entity' && query.queryKey[3] === result.id),
      }),
  });
}

function isSheet(value: unknown): value is EntitySheet {
  return typeof value === 'object' && value !== null && 'template' in value;
}

export function useCreateEntity(projectId: string) {
  return useSheetMutation(projectId, ({ categoryId, name }: { categoryId: string; name: string }) =>
    commands.entityCreate(projectId, categoryId, name),
  );
}

export function useRenameEntity(projectId: string) {
  return useSheetMutation(projectId, ({ id, name }: { id: string; name: string }) =>
    commands.entityRename(projectId, id, name),
  );
}

export function useSetSummary(projectId: string) {
  return useSheetMutation(projectId, ({ id, summary }: { id: string; summary: string }) =>
    commands.entitySetSummary(projectId, id, summary),
  );
}

export function useSetAliases(projectId: string) {
  return useSheetMutation(projectId, ({ id, aliases }: { id: string; aliases: string[] }) =>
    commands.entitySetAliases(projectId, id, aliases),
  );
}

export function useSetValue(projectId: string) {
  return useSheetMutation(
    projectId,
    ({ id, fieldId, value }: { id: string; fieldId: string; value: unknown }) =>
      commands.entitySetValue(projectId, id, fieldId, value),
  );
}

export function useSetSectionHidden(projectId: string) {
  return useSheetMutation(
    projectId,
    ({ id, sectionId, hidden }: { id: string; sectionId: string; hidden: boolean }) =>
      commands.entitySetSectionHidden(projectId, id, sectionId, hidden),
  );
}

export function useDuplicateEntity(projectId: string) {
  return useSheetMutation(projectId, (id: string) => commands.entityDuplicate(projectId, id));
}

export function useDeleteEntity(projectId: string) {
  return useSheetMutation(projectId, (id: string) => commands.entityDelete(projectId, id));
}

export function useRestoreEntity(projectId: string) {
  return useSheetMutation(projectId, (id: string) => commands.entityRestore(projectId, id));
}

export function usePurgeEntity(projectId: string) {
  return useSheetMutation(projectId, (id: string) => commands.entityPurge(projectId, id));
}

export function useRestoreChange(projectId: string) {
  return useSheetMutation(projectId, (changeId: string) =>
    commands.entityChangeRestore(projectId, changeId),
  );
}

export function useChangeTemplate(projectId: string) {
  return useSheetMutation(projectId, ({ id, templateId }: { id: string; templateId: string }) =>
    commands.entityChangeTemplate(projectId, id, templateId),
  );
}

export function useSetTags(projectId: string) {
  return useSheetMutation(projectId, ({ id, tags }: { id: string; tags: string[] }) =>
    commands.entitySetTags(projectId, id, tags),
  );
}

export function useSetImage(projectId: string) {
  return useSheetMutation(projectId, ({ id, assetId }: { id: string; assetId: string | null }) =>
    commands.entitySetImage(projectId, id, assetId),
  );
}
