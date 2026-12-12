import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type Board, type PlotArc } from '@/shared/api';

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

export function useBoards(projectId: string) {
  return useQuery({
    queryKey: queryKeys.boards(projectId),
    queryFn: () => commands.boardsList(projectId),
  });
}

export function useBoard(projectId: string, id: string) {
  return useQuery({
    queryKey: queryKeys.board(projectId, id),
    queryFn: () => commands.boardGet(projectId, id),
  });
}

/**
 * Mudança que devolve o quadro inteiro: ele entra no cache na hora (sem
 * piscar ao mover um cartão) e o resto do planejamento é relido.
 */
export function useBoardMutation<TInput>(
  projectId: string,
  boardId: string,
  mutationFn: (input: TInput) => Promise<Board>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (board) => {
      queryClient.setQueryData(queryKeys.board(projectId, boardId), board);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.plot(projectId) }),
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

export function useArcs(projectId: string) {
  return useQuery({
    queryKey: queryKeys.arcs(projectId),
    queryFn: () => commands.arcsList(projectId),
  });
}

export function useArc(projectId: string, id: string) {
  return useQuery({
    queryKey: queryKeys.arc(projectId, id),
    queryFn: () => commands.arcGet(projectId, id),
  });
}

export function useEntityArcs(projectId: string, entityId: string) {
  return useQuery({
    queryKey: queryKeys.entityArcs(projectId, entityId),
    queryFn: () => commands.entityArcs(projectId, entityId),
  });
}

/** Mudança que devolve o arco inteiro: ele entra no cache na hora. */
export function useArcMutation<TInput>(
  projectId: string,
  arcId: string,
  mutationFn: (input: TInput) => Promise<PlotArc>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (arc) => {
      queryClient.setQueryData(queryKeys.arc(projectId, arcId), arc);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.plot(projectId) }),
  });
}
