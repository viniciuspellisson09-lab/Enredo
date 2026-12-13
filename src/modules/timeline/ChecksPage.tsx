import { Link, useParams } from '@tanstack/react-router';
import { useId, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useCategories } from '@/modules/sheets/queries';
import {
  commands,
  type Category,
  type RelatedEntity,
  type RelationshipAnchor,
  type TimelineCheck,
  type TimelineWarning,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Textarea } from '@/shared/ui/field';
import { PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { EntityLink } from './EventSection';
import { useCheckMutation, useTimelineChecks } from './queries';
import { TimelineNav } from './TimelineNav';

const REASON_MAX = 500;

export function GuardianTimeline({
  projectId,
  onClose,
}: {
  projectId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const checks = useTimelineChecks(projectId);
  const text = useCheckText();
  const open = checks.data?.checks.filter((check) => !check.ignored) ?? [];
  return (
    <section
      className="space-y-2 border-l-2 border-primary pl-3 text-sm"
      aria-label={t('canon.local')}
    >
      <h4 className="font-semibold">{t('canon.local')}</h4>
      <p className="text-xs text-muted-foreground">{t('canon.localHint')}</p>
      {checks.error ? (
        <ErrorState error={checks.error} onRetry={() => void checks.refetch()} />
      ) : !checks.data ? (
        <LoadingState />
      ) : open.length ? (
        <ul className="max-h-40 space-y-2 overflow-y-auto">
          {open.map((check) => (
            <li key={check.warning.key}>
              <span className="font-medium">
                {check.severity === 'conflict' ? t('canon.conflict') : t('canon.notice')} ·{' '}
              </span>
              {text(check.warning)}
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('canon.clear')}</p>
      )}
      <Link
        to="/projects/$projectId/timeline/checks"
        params={{ projectId }}
        onClick={onClose}
        className="inline-block text-primary underline underline-offset-4"
      >
        {t('canon.inspect')}
      </Link>
    </section>
  );
}

/** O porquê de cada aviso, numa frase. */
function useCheckText() {
  const { t } = useTranslation();
  const scene = (anchor: RelationshipAnchor | undefined) => {
    const label = anchor ? anchor.label : '';
    return label === '' ? t('timeline.checks.untitled') : label;
  };
  return (warning: TimelineWarning): string => {
    const event = warning.event?.name ?? '';
    const period = warning.periodName ?? '';
    const entity = warning.entity?.name ?? '';
    const other = warning.otherEvent?.name ?? '';
    switch (warning.kind) {
      case 'endBeforeStart':
        return warning.periodId
          ? t('timeline.warning.periodEndBeforeStart', { period })
          : t('timeline.warning.endBeforeStart', { event });
      case 'outsideCalendar':
        return warning.periodId
          ? t('timeline.warning.periodOutsideCalendar', { period })
          : t('timeline.warning.outsideCalendar', { event });
      case 'twoPlacesAtOnce':
        return t('timeline.warning.twoPlacesAtOnce', { entity, event, other });
      case 'beforeBirth':
        return t('timeline.warning.beforeBirth', { entity, event });
      case 'afterDeath':
        return t('timeline.warning.afterDeath', { entity, event });
      case 'sceneOutOfOrder':
        return t('timeline.warning.sceneOutOfOrder', {
          scene: scene(warning.scenes[0]),
          other: scene(warning.scenes[1]),
        });
      case 'relationshipOutOfOrder': {
        const pair = { entity, other: warning.otherEntity?.name ?? '' };
        return warning.event
          ? t('timeline.warning.relationshipEventOutOfOrder', {
              ...pair,
              event,
              previous: other,
            })
          : t('timeline.warning.relationshipSceneOutOfOrder', {
              ...pair,
              scene: scene(warning.scenes[0]),
              previous: scene(warning.scenes[1]),
            });
      }
    }
  };
}

const linkClass =
  'rounded-sm text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring';

function SceneLink({ anchor }: { anchor: RelationshipAnchor }) {
  const { t } = useTranslation();
  const kind =
    anchor.nodeKind === 'scene' ? t('timeline.checks.scene') : t('timeline.checks.chapter');
  const text = `${kind}: ${anchor.label || t('timeline.checks.untitled')}`;
  if (!anchor.bookId) return <span>{text}</span>;
  return (
    <Link
      from="/projects/$projectId"
      to="./books/$bookId/write/$nodeId"
      params={{ bookId: anchor.bookId, nodeId: anchor.id }}
      className={linkClass}
    >
      {text}
    </Link>
  );
}

/** Tudo o que o aviso cita, para conferir: acontecimentos, fichas e cenas. */
function CheckLinks({ warning, categories }: { warning: TimelineWarning; categories: Category[] }) {
  const { t } = useTranslation();
  const entities = [warning.entity, warning.otherEntity, warning.event, warning.otherEvent].filter(
    (entity): entity is RelatedEntity => entity !== null,
  );
  const unique = entities.filter(
    (entity, index) => entities.findIndex((other) => other.id === entity.id) === index,
  );
  if (unique.length === 0 && warning.scenes.length === 0) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[0.75rem] text-muted-foreground">
      <span>{t('timeline.checks.see')}</span>
      {unique.map((entity) => (
        <EntityLink key={entity.id} entity={entity} categories={categories} />
      ))}
      {warning.scenes.map((anchor) => (
        <SceneLink key={anchor.id} anchor={anchor} />
      ))}
    </p>
  );
}

function CheckRow({
  check,
  categories,
  text,
  onMark,
  onRestore,
  restoring,
}: {
  check: TimelineCheck;
  categories: Category[];
  text: string;
  onMark: () => void;
  onRestore: () => void;
  restoring: boolean;
}) {
  const { t } = useTranslation();
  const textId = useId();
  return (
    <li
      data-check={check.warning.kind}
      data-check-key={check.warning.key}
      className={cn(
        'flex items-start gap-4 border-b border-l-2 border-b-border py-2.5 pr-1 pl-3',
        check.ignored
          ? 'border-l-border'
          : check.severity === 'conflict'
            ? 'border-l-primary'
            : 'border-l-foreground/40',
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p id={textId} className="text-[0.875rem] leading-relaxed text-foreground">
          {text}
        </p>
        {check.ignored ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {t('timeline.checks.ignoredReason', { reason: check.ignored.reason })}
          </p>
        ) : null}
        <CheckLinks warning={check.warning} categories={categories} />
      </div>
      {check.ignored ? (
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 text-muted-foreground"
          aria-describedby={textId}
          disabled={restoring}
          onClick={onRestore}
        >
          {t('timeline.checks.restore')}
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 text-muted-foreground"
          aria-describedby={textId}
          onClick={onMark}
        >
          {t('timeline.checks.mark')}
        </Button>
      )}
    </li>
  );
}

function MarkForm({
  text,
  pending,
  error,
  onSubmit,
}: {
  text: string;
  pending: boolean;
  error: unknown;
  onSubmit: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (pending || reason.trim() === '') return;
    onSubmit(reason);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="border-l-2 border-border pl-3 text-[0.875rem] text-foreground">{text}</p>
      <Field label={t('timeline.checks.reason')} hint={t('timeline.checks.reasonHint')}>
        {(control) => (
          <Textarea
            {...control}
            name="reason"
            autoFocus
            className="min-h-20"
            maxLength={REASON_MAX}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        )}
      </Field>
      {error ? <ErrorState error={error} title={t('timeline.actionError')} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending || reason.trim() === ''}>
          {pending ? t('timeline.saving') : t('timeline.checks.markConfirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CheckList({
  label,
  checks,
  empty,
  ...row
}: {
  label: string;
  checks: TimelineCheck[];
  empty: string;
  categories: Category[];
  textOf: (warning: TimelineWarning) => string;
  onMark: (check: TimelineCheck) => void;
  onRestore: (check: TimelineCheck) => void;
  restoring: string | null;
}) {
  if (checks.length === 0) {
    return <p className="-mt-1 text-[0.8125rem] text-muted-foreground">{empty}</p>;
  }
  return (
    <ul aria-label={label} className="-mt-4 flex flex-col">
      {checks.map((check) => (
        <CheckRow
          key={check.warning.key}
          check={check}
          categories={row.categories}
          text={row.textOf(check.warning)}
          onMark={() => {
            row.onMark(check);
          }}
          onRestore={() => {
            row.onRestore(check);
          }}
          restoring={row.restoring === check.warning.key}
        />
      ))}
    </ul>
  );
}

/**
 * Verificação temporal: o que não fecha na cronologia, com o porquê e os
 * links para conferir. Nada é bloqueado; o que for de propósito se marca
 * como intencional, com o motivo.
 */
export function ChecksPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const checks = useTimelineChecks(projectId);
  const categories = useCategories(projectId);
  const textOf = useCheckText();
  const [marking, setMarking] = useState<TimelineCheck | null>(null);
  const ignore = useCheckMutation(projectId, ({ key, reason }: { key: string; reason: string }) =>
    commands.timelineCheckIgnore(projectId, key, reason),
  );
  const restore = useCheckMutation(projectId, (key: string) =>
    commands.timelineCheckRestore(projectId, key),
  );

  let body: React.ReactNode;
  if (checks.isError || categories.isError) {
    body = (
      <ErrorState
        error={checks.error ?? categories.error}
        title={t('timeline.checks.loadError')}
        onRetry={() => {
          void checks.refetch();
          void categories.refetch();
        }}
      />
    );
  } else if (!checks.data || !categories.data) {
    body = <LoadingState label={t('timeline.checks.loading')} />;
  } else {
    const all = checks.data.checks;
    const open = all.filter((check) => !check.ignored);
    const row = {
      categories: categories.data,
      textOf,
      onMark: (check: TimelineCheck) => {
        ignore.reset();
        setMarking(check);
      },
      onRestore: (check: TimelineCheck) => {
        restore.mutate(check.warning.key);
      },
      restoring: restore.isPending ? restore.variables : null,
    };
    const ignored = all.filter((check) => check.ignored);
    body = (
      <>
        <p className="max-w-prose text-[0.875rem] leading-relaxed text-muted-foreground">
          {open.length === 0 ? t('timeline.checks.allClear') : t('timeline.checks.intro')}
        </p>
        {restore.error ? (
          <ErrorState error={restore.error} title={t('timeline.actionError')} />
        ) : null}
        <PageSection
          id="conflitos"
          title={t('timeline.checks.conflicts')}
          description={t('timeline.checks.conflictsDescription')}
        >
          <CheckList
            label={t('timeline.checks.conflicts')}
            checks={open.filter((check) => check.severity === 'conflict')}
            empty={t('timeline.checks.noConflicts')}
            {...row}
          />
        </PageSection>
        <PageSection
          id="avisos"
          title={t('timeline.checks.notices')}
          description={t('timeline.checks.noticesDescription')}
        >
          <CheckList
            label={t('timeline.checks.notices')}
            checks={open.filter((check) => check.severity === 'notice')}
            empty={t('timeline.checks.noNotices')}
            {...row}
          />
        </PageSection>
        {ignored.length > 0 ? (
          <PageSection
            id="intencionais"
            title={t('timeline.checks.ignored')}
            description={t('timeline.checks.ignoredDescription')}
          >
            <CheckList label={t('timeline.checks.ignored')} checks={ignored} empty="" {...row} />
          </PageSection>
        ) : null}
      </>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <TimelineNav projectId={projectId} openConflicts={checks.data?.openConflicts ?? 0} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-10 pt-8 pb-16">{body}</div>
      </div>
      <Dialog
        open={marking !== null}
        onOpenChange={(next) => {
          if (!next) setMarking(null);
        }}
      >
        {marking ? (
          <DialogContent
            title={t('timeline.checks.markTitle')}
            description={t('timeline.checks.markDescription')}
          >
            <MarkForm
              text={textOf(marking.warning)}
              pending={ignore.isPending}
              error={ignore.error}
              onSubmit={(reason) => {
                ignore.mutate(
                  { key: marking.warning.key, reason },
                  {
                    onSuccess: () => {
                      setMarking(null);
                    },
                  },
                );
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
