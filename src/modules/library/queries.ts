import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import {
  commands,
  projectClosed,
  queryKeys,
  type ProjectDetails,
  type ProjectSummary,
} from '@/shared/api';

export function useLibrary() {
  return useQuery({
    queryKey: queryKeys.library,
    // Depois de sair de um projeto, espera o fechamento, que grava o progresso.
    queryFn: async () => {
      await projectClosed();
      return commands.libraryList();
    },
  });
}

/**
 * Depois de qualquer alteração, a lista é lida de novo do núcleo: a
 * biblioteca mostra sempre o que está gravado, nunca um estado presumido.
 */
async function refreshAfterChange(queryClient: QueryClient, project?: ProjectSummary) {
  if (project) {
    queryClient.setQueryData(queryKeys.project(project.id), project);
  }
  await queryClient.invalidateQueries({ queryKey: queryKeys.library });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (details: ProjectDetails) => commands.libraryCreateProject(details),
    onSuccess: (project) => refreshAfterChange(queryClient, project),
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, details }: { id: string; details: ProjectDetails }) =>
      commands.libraryUpdateProject(id, details),
    onSuccess: (project) => refreshAfterChange(queryClient, project),
  });
}

export function useSetProjectArchived() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      commands.librarySetProjectArchived(id, archived),
    onSuccess: (project) => refreshAfterChange(queryClient, project),
  });
}

export function useDuplicateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      commands.libraryDuplicateProject(id, name),
    onSuccess: (project) => refreshAfterChange(queryClient, project),
  });
}

export function useForgetMissingProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => commands.libraryForgetMissingProject(id),
    onSuccess: () => refreshAfterChange(queryClient),
  });
}

/** Abre o seletor de imagens do sistema; o resultado é `null` se o autor cancelar. */
export function useChooseProjectCover() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => commands.projectCoverChoose(id),
    onSuccess: async (project) => {
      if (project) await refreshAfterChange(queryClient, project);
    },
  });
}

export function useRemoveProjectCover() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => commands.projectCoverRemove(id),
    onSuccess: (project) => refreshAfterChange(queryClient, project),
  });
}

/** Abre o seletor de arquivos do sistema e confere o backup escolhido. */
export function useChooseBackupFile() {
  return useMutation({ mutationFn: commands.backupChooseFile });
}

/** Confere um backup da pasta de backups, pelo nome do arquivo. */
export function useCheckBackup() {
  return useMutation({ mutationFn: (fileName: string) => commands.backupCheck(fileName) });
}

export function useRestoreBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ token, name }: { token: string; name: string }) =>
      commands.backupRestore(token, name),
    onSuccess: (project) => refreshAfterChange(queryClient, project),
  });
}

/** Exclui o projeto depois do backup final, que é devolvido. */
export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, confirmName }: { id: string; confirmName: string }) =>
      commands.libraryDeleteProject(id, confirmName),
    // Só a lista muda. As consultas do projeto excluído (ainda na tela, até
    // o autor sair dela) não são refeitas: o núcleo responderia NOT_FOUND.
    onSuccess: () => refreshAfterChange(queryClient),
  });
}
