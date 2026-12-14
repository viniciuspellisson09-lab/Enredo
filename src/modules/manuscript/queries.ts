import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  commands,
  queryKeys,
  type BookDetails,
  type NewNode,
  type NodeDetails,
} from '@/shared/api';

import type { Placement } from './structure';

export function useBooks(projectId: string) {
  return useQuery({
    queryKey: queryKeys.books(projectId),
    queryFn: () => commands.booksList(projectId),
  });
}

export function useOutline(projectId: string, bookId: string) {
  return useQuery({
    queryKey: queryKeys.outline(projectId, bookId),
    queryFn: () => commands.manuscriptOutline(projectId, bookId),
  });
}

export function useTrash(projectId: string) {
  return useQuery({
    queryKey: queryKeys.trash(projectId),
    queryFn: () => commands.trashList(projectId),
  });
}

/**
 * Depois de qualquer alteração, livros, estruturas e lixeira são lidos de
 * novo do núcleo: a tela mostra o que está gravado, nunca um estado presumido.
 */
function useRefreshContent(projectId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.books(projectId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.outlines(projectId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.trash(projectId) }),
    ]);
}

function useContentMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const refresh = useRefreshContent(projectId);
  return useMutation({
    mutationFn,
    // Também depois de um erro: o que a tela mostra pode estar desatualizado.
    onSettled: refresh,
  });
}

export function useCreateBook(projectId: string) {
  return useContentMutation(projectId, (details: BookDetails) =>
    commands.booksCreate(projectId, details),
  );
}

export function useUpdateBook(projectId: string) {
  return useContentMutation(projectId, ({ id, details }: { id: string; details: BookDetails }) =>
    commands.booksUpdate(projectId, id, details),
  );
}

export function useSetBookArchived(projectId: string) {
  return useContentMutation(projectId, ({ id, archived }: { id: string; archived: boolean }) =>
    commands.booksSetArchived(projectId, id, archived),
  );
}

/** Abre o seletor de imagens do sistema; o resultado é `null` se o autor cancelar. */
export function useChooseBookCover(projectId: string) {
  return useContentMutation(projectId, (id: string) => commands.bookCoverChoose(projectId, id));
}

export function useRemoveBookCover(projectId: string) {
  return useContentMutation(projectId, (id: string) => commands.bookCoverRemove(projectId, id));
}

export function useMoveBook(projectId: string) {
  return useContentMutation(projectId, ({ id, index }: { id: string; index: number }) =>
    commands.booksMove(projectId, id, index),
  );
}

export function useDeleteBook(projectId: string) {
  return useContentMutation(projectId, (id: string) => commands.booksDelete(projectId, id));
}

export function useCreateNode(projectId: string, bookId: string) {
  return useContentMutation(projectId, (node: NewNode) =>
    commands.manuscriptCreateNode(projectId, bookId, node),
  );
}

export function useUpdateNode(projectId: string) {
  return useContentMutation(projectId, ({ id, details }: { id: string; details: NodeDetails }) =>
    commands.manuscriptUpdateNode(projectId, id, details),
  );
}

export function useMoveNode(projectId: string) {
  return useContentMutation(projectId, ({ id, to }: { id: string; to: Placement }) =>
    commands.manuscriptMoveNode(projectId, id, to.parentId, to.index),
  );
}

export function useDeleteNode(projectId: string) {
  return useContentMutation(projectId, (id: string) =>
    commands.manuscriptDeleteNode(projectId, id),
  );
}

export function useRestoreFromTrash(projectId: string) {
  return useContentMutation(projectId, (id: string) => commands.trashRestore(projectId, id));
}

export function usePurgeFromTrash(projectId: string) {
  return useContentMutation(projectId, (id: string) => commands.trashPurge(projectId, id));
}

export function useEmptyTrash(projectId: string) {
  return useContentMutation(projectId, () => commands.trashEmpty(projectId));
}

export function useCheckStructure(projectId: string) {
  return useMutation({ mutationFn: () => commands.projectCheckStructure(projectId) });
}
