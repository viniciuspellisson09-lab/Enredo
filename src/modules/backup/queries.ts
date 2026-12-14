import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type BackupOptions, type BackupSettingsView } from '@/shared/api';

export function useBackups(projectId: string) {
  return useQuery({
    queryKey: queryKeys.backups(projectId),
    queryFn: () => commands.backupsList(projectId),
  });
}

export function useCreateBackup(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => commands.backupCreate(projectId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.backups(projectId) }),
  });
}

export function useOpenBackupsFolder() {
  return useMutation({ mutationFn: commands.backupsOpenFolder });
}

export function useBackupSettings() {
  return useQuery({ queryKey: queryKeys.backupSettings, queryFn: commands.settingsGetBackup });
}

/** Guarda as preferências devolvidas pelo núcleo; uma pasta nova muda as listas. */
async function storeSettings(queryClient: QueryClient, settings: BackupSettingsView | null) {
  if (!settings) return;
  queryClient.setQueryData(queryKeys.backupSettings, settings);
  await queryClient.invalidateQueries({ queryKey: queryKeys.allBackups });
}

export function useSetBackupOptions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (options: BackupOptions) => commands.settingsSetBackupOptions(options),
    onSuccess: (settings) => storeSettings(queryClient, settings),
  });
}

/** Abre o seletor de pastas do sistema; cancelar não muda nada. */
export function useChooseBackupFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: commands.settingsChooseBackupFolder,
    onSuccess: (settings) => storeSettings(queryClient, settings),
  });
}

export function useResetBackupFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: commands.settingsResetBackupFolder,
    onSuccess: (settings) => storeSettings(queryClient, settings),
  });
}
