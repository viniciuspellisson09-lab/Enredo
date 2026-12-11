import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type Template } from '@/shared/api';

export function useTemplates(projectId: string) {
  return useQuery({
    queryKey: queryKeys.templates(projectId),
    queryFn: () => commands.templatesList(projectId),
  });
}

export function useTemplate(projectId: string, id: string) {
  return useQuery({
    queryKey: queryKeys.template(projectId, id),
    queryFn: () => commands.templateGet(projectId, id),
  });
}

function isTemplate(value: unknown): value is Template {
  return typeof value === 'object' && value !== null && 'sections' in value && 'name' in value;
}

/**
 * Toda mudança de categoria ou de modelo relê o que depende dela (listas,
 * fichas abertas, contagens). Um modelo devolvido entra direto no cache.
 */
export function useSetupMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (result) => {
      if (isTemplate(result)) {
        queryClient.setQueryData(queryKeys.template(projectId, result.id), result);
      }
    },
    onSettled: (result) =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.sheets(projectId),
        predicate: (query) =>
          !(
            isTemplate(result) &&
            query.queryKey[2] === 'template' &&
            query.queryKey[3] === result.id
          ),
      }),
  });
}
