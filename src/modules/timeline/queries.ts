import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { commands, queryKeys, type EventDetails, type TimelineChecks } from '@/shared/api';

export function useCalendars(projectId: string) {
  return useQuery({
    queryKey: queryKeys.calendars(projectId),
    queryFn: () => commands.calendarsList(projectId),
  });
}

export function useEventDetails(projectId: string, entityId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.event(projectId, entityId),
    queryFn: () => commands.eventGet(projectId, entityId),
    enabled,
  });
}

export function useTimeline(projectId: string, calendarId: string | null) {
  return useQuery({
    queryKey: queryKeys.timeline(projectId, calendarId),
    queryFn: () => commands.timelineGet(projectId, calendarId),
  });
}

/**
 * Mudança num acontecimento: a resposta entra no cache dele; a linha do
 * tempo e as contagens dos calendários são relidas.
 */
export function useEventMutation<TInput>(
  projectId: string,
  entityId: string,
  mutationFn: (input: TInput) => Promise<EventDetails>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (details) => {
      queryClient.setQueryData(queryKeys.event(projectId, entityId), details);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.timelines(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.calendars(projectId) }),
      ]),
  });
}

/** Mudanças na linha do tempo, nos períodos ou nos calendários: relê tudo das fichas. */
export function useTimelineMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.sheets(projectId) }),
  });
}

export function useTimelineChecks(projectId: string) {
  return useQuery({
    queryKey: queryKeys.timelineChecks(projectId),
    queryFn: () => commands.timelineChecks(projectId),
  });
}

/** Marcar ou desmarcar um aviso: a resposta já é a verificação inteira. */
export function useCheckMutation<TInput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TimelineChecks>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (checks) => {
      queryClient.setQueryData(queryKeys.timelineChecks(projectId), checks);
    },
  });
}

export function useTimelineViews(projectId: string) {
  return useQuery({
    queryKey: queryKeys.timelineViews(projectId),
    queryFn: () => commands.timelineViewsList(projectId),
  });
}

export function useViewMutation<TInput, TOutput>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.timelineViews(projectId) }),
  });
}
