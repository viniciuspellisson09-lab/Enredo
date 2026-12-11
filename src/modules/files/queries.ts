import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys } from '@/shared/api';

export function useAssets(projectId: string) {
  return useQuery({
    queryKey: queryKeys.assets(projectId),
    queryFn: () => commands.assetsList(projectId),
  });
}

export function useAssetFolders(projectId: string) {
  return useQuery({
    queryKey: queryKeys.assetFolders(projectId),
    queryFn: () => commands.assetFoldersList(projectId),
  });
}

export function useAssetDetails(projectId: string, id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.assetDetails(projectId, id ?? ''),
    queryFn: () => commands.assetDetails(projectId, id ?? ''),
    enabled: id !== undefined,
  });
}

export function useAssetTrash(projectId: string) {
  return useQuery({
    queryKey: queryKeys.assetTrash(projectId),
    queryFn: () => commands.assetsTrash(projectId),
  });
}

/** Todas as tags do projeto (fichas, notas e arquivos), para sugerir. */
export function useTags(projectId: string) {
  return useQuery({
    queryKey: queryKeys.tags(projectId),
    queryFn: () => commands.tagsList(projectId),
  });
}

/**
 * Os bytes de uma imagem ou áudio. O id é do conteúdo (nunca muda), então
 * nada precisa ser lido de novo.
 */
export function useAssetBytes(projectId: string, id: string | null) {
  return useQuery({
    queryKey: queryKeys.assetBytes(projectId, id ?? ''),
    queryFn: () => commands.assetBytes(projectId, id ?? ''),
    enabled: id !== null,
    staleTime: Infinity,
  });
}

/**
 * Mudança no acervo: fichas, notas e listas são relidas (tudo fica sob a
 * chave das fichas do projeto).
 */
export function useFilesMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.sheets(projectId) }),
  });
}
