import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type ChangedText } from '@/shared/api';
import { useWhen } from '@/shared/i18n/use-when';
import { Button } from '@/shared/ui/button';

function ChangedTextItem({ projectId, text }: { projectId: string; text: ChangedText }) {
  const { t } = useTranslation();
  const when = useWhen();
  return (
    <li className="flex flex-wrap items-baseline gap-x-2">
      <Link
        to="/projects/$projectId/books/$bookId/write/$nodeId"
        params={{ projectId, bookId: text.bookId, nodeId: text.nodeId }}
        className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        {text.title || t(`structure.untitled.${text.kind}`)}
      </Link>
      <span className="text-muted-foreground">
        {text.bookTitle}
        {' · '}
        {t('project.previousSession.savedAt', { when: when(text.savedAt) })}
      </span>
    </li>
  );
}

/**
 * Aviso de que o Enredo não foi fechado normalmente na última vez que este
 * projeto esteve aberto, com os textos salvos naquela sessão.
 */
export function PreviousSessionNotice({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const key = queryKeys.previousSession(projectId);
  const session = useQuery({
    queryKey: key,
    queryFn: () => commands.projectPreviousSession(projectId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const dismiss = useMutation({
    mutationFn: () => commands.projectDismissPreviousSession(projectId),
    onSuccess: () => {
      queryClient.setQueryData(key, null);
    },
  });

  // Sem aviso, ou sem conseguir lê-lo: nada a mostrar. Uma falha aqui não
  // deve atrapalhar a abertura do projeto.
  if (!session.data) return null;

  return (
    <section
      aria-labelledby="sessao-anterior"
      className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4"
    >
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="sessao-anterior" className="font-medium text-foreground">
            {t('project.previousSession.title')}
          </h2>
          <p className="text-muted-foreground">{t('project.previousSession.description')}</p>
        </div>
      </div>
      <ul
        aria-label={t('project.previousSession.listLabel')}
        className="flex flex-col gap-1.5 pl-7 text-[0.875rem]"
      >
        {session.data.changedTexts.map((text) => (
          <ChangedTextItem key={text.nodeId} projectId={projectId} text={text} />
        ))}
      </ul>
      <div className="pl-7">
        <Button
          variant="outline"
          size="sm"
          disabled={dismiss.isPending}
          onClick={() => {
            dismiss.mutate();
          }}
        >
          {t('project.previousSession.dismiss')}
        </Button>
      </div>
    </section>
  );
}
