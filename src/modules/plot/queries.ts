import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys } from '@/shared/api';

export function useThreads(projectId: string) {
  return useQuery({
    queryKey: queryKeys.plotThreads(projectId),
    queryFn: () => commands.plotThreadsList(projectId),
  });
}

export function useThreadUses(projectId: string, id: string) {
  return useQuery({
    queryKey: queryKeys.plotThreadUses(projectId, id),
    queryFn: () => commands.plotThreadUses(projectId, id),
  });
}

export function usePlotTrash(projectId: string) {
  return useQuery({
    queryKey: queryKeys.plotTrash(projectId),
    queryFn: () => commands.plotTrash(projectId),
  });
}

export function useBookPlans(projectId: string, bookId: string) {
  return useQuery({
    queryKey: queryKeys.bookPlans(projectId, bookId),
    queryFn: () => commands.bookScenePlans(projectId, bookId),
  });
}

export function useScenePlan(projectId: string, nodeId: string) {
  return useQuery({
    queryKey: queryKeys.scenePlan(projectId, nodeId),
    queryFn: () => commands.scenePlanGet(projectId, nodeId),
  });
}

/**
 * Mudança no planejamento: todo o planejamento é relido do núcleo (linhas,
 * contagens, Storyboard, painel da cena), mesmo depois de um erro.
 */
export function usePlotMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.plot(projectId) }),
  });
}
