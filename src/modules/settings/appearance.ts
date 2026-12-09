import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type AppearanceSettings, type Theme } from '@/shared/api';

/** Aplica o tema ao documento. A classe `dark` ativa os tokens do tema escuro. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
}

export function useAppearance() {
  return useQuery({
    queryKey: queryKeys.appearance,
    queryFn: commands.settingsGetAppearance,
    staleTime: Infinity,
  });
}

/**
 * Grava o tema. A interface muda na hora (atualização otimista); se a
 * gravação falhar, volta ao valor anterior para nunca mostrar algo que não
 * está salvo.
 */
export function useSetTheme() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (theme: Theme) => commands.settingsSetTheme(theme),
    onMutate: async (theme) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.appearance });
      const previous = queryClient.getQueryData<AppearanceSettings>(queryKeys.appearance);
      queryClient.setQueryData<AppearanceSettings>(queryKeys.appearance, { theme });
      return { previous };
    },
    onError: (_error, _theme, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.appearance, context.previous);
      }
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.appearance, saved);
    },
  });
}
