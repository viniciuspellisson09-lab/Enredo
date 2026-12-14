import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type Note } from '@/shared/api';

export function useNotes(projectId: string) {
  return useQuery({
    queryKey: queryKeys.notes(projectId),
    queryFn: () => commands.notesList(projectId),
  });
}

export function useNote(projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.note(projectId, id ?? ''),
    queryFn: () => commands.noteGet(projectId, id ?? ''),
    enabled: id !== undefined,
  });
}

export function useNoteTrash(projectId: string) {
  return useQuery({
    queryKey: queryKeys.noteTrash(projectId),
    queryFn: () => commands.notesTrash(projectId),
  });
}

function isNote(value: unknown): value is Note {
  return typeof value === 'object' && value !== null && 'links' in value && 'urls' in value;
}

/**
 * Mudança numa nota: a nota devolvida entra no cache, e o resto (listas,
 * fichas ligadas, acervo) é relido.
 */
export function useNoteMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (result) => {
      if (isNote(result)) queryClient.setQueryData(queryKeys.note(projectId, result.id), result);
    },
    onSettled: (result) =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.sheets(projectId),
        predicate: (query) =>
          !(isNote(result) && query.queryKey[2] === 'note' && query.queryKey[3] === result.id),
      }),
  });
}

/**
 * Gravação do texto: só a lista de notas é relida (palavras e data). A nota
 * aberta não muda de conteúdo, o editor já tem o texto.
 */
export function useSaveNoteContent(projectId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: unknown) => commands.noteSetContent(projectId, id, content),
    onSuccess: (summary) => {
      queryClient.setQueryData<Note>(queryKeys.note(projectId, id), (note) =>
        note ? { ...note, ...summary } : note,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.notes(projectId) }),
  });
}
