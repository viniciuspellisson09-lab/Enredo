import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { EllipsisVertical, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { NameDialog } from '@/modules/sheets/NameDialog';
import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import {
  commands,
  type ArcFields,
  type ArcMark,
  type ArcPoint,
  type ArcPointFields,
  type ArcSummary,
  type PlotArc,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Field, Select } from '@/shared/ui/field';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';
import { UndoNotice } from '@/shared/ui/undo-notice';

import { TENSIONS, arcFieldsOf, canStep, fieldsOf, subjectFields, subjectOf } from './arcs';
import { MarkDialog } from './MarkDialog';
import { PlotNav } from './PlotNav';
import { useArc, useArcMutation, useArcs, usePlotMutation, useThreads } from './queries';
import { TensionChart } from './TensionChart';
import { toneClass } from './tones';

const versal = 'text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase';
const rowActive =
  'aria-[current]:before:absolute aria-[current]:before:inset-y-2 aria-[current]:before:left-0 aria-[current]:before:w-0.5 aria-[current]:before:bg-primary';
const linkClass =
  'rounded-sm font-serif break-words text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring';

/** Fichas e linhas que podem ter um arco, como opções agrupadas. */
function SubjectOptions({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const entities = useAllEntities(projectId).data ?? [];
  const threads = useThreads(projectId).data ?? [];
  return (
    <>
      {entities.length > 0 ? (
        <optgroup label={t('plot.arcs.sheetsGroup')}>
          {entities.map((entity) => (
            <option key={entity.id} value={`entity:${entity.id}`}>
              {entity.name}
            </option>
          ))}
        </optgroup>
      ) : null}
      {threads.length > 0 ? (
        <optgroup label={t('plot.arcs.threadsGroup')}>
          {threads.map((thread) => (
            <option key={thread.id} value={`thread:${thread.id}`}>
              {thread.name}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}

/** Rascunho de um campo que grava ao sair; segue o valor gravado quando ele muda. */
function useDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  return [draft, setDraft] as const;
}

function MarkCell({ projectId, point }: { projectId: string; point: ArcPoint }) {
  const { t } = useTranslation();
  const kind = t(
    point.scene
      ? 'plot.arcs.markKinds.scene'
      : point.card
        ? 'plot.arcs.markKinds.card'
        : 'plot.arcs.markKinds.event',
  );
  const order = point.inBookOrder ? ` · ${t('plot.arcs.inBookOrder')}` : '';
  if (point.scene) {
    return (
      <span className="flex flex-col">
        <Link
          to="/projects/$projectId/books/$bookId/write/$nodeId"
          params={{ projectId, bookId: point.scene.bookId, nodeId: point.scene.id }}
          className={linkClass}
        >
          {point.scene.title}
        </Link>
        <span className="text-[0.75rem] text-muted-foreground">
          {kind}
          {order}
        </span>
      </span>
    );
  }
  if (point.card) {
    return (
      <span className="flex flex-col">
        <Link
          to="/projects/$projectId/plot/boards"
          params={{ projectId }}
          search={{ board: point.card.boardId, card: point.card.id }}
          className={linkClass}
        >
          {point.card.title}
        </Link>
        <span className="text-[0.75rem] text-muted-foreground">
          {kind} · {point.card.boardName}
          {order}
        </span>
      </span>
    );
  }
  if (point.event) {
    return (
      <span className="flex flex-col">
        <Link
          to="/projects/$projectId/world"
          params={{ projectId }}
          search={{ category: point.event.categoryId, entity: point.event.id }}
          className={linkClass}
        >
          {point.event.name}
        </Link>
        <span className="text-[0.75rem] text-muted-foreground">{kind}</span>
      </span>
    );
  }
  return null;
}

function PointRow({
  projectId,
  point,
  number,
  selected,
  canUp,
  canDown,
  disabled,
  onSelect,
  onSave,
  onMove,
  onMark,
  onDelete,
}: {
  projectId: string;
  point: ArcPoint;
  number: number;
  selected: boolean;
  canUp: boolean;
  canDown: boolean;
  disabled: boolean;
  onSelect: () => void;
  onSave: (fields: ArcPointFields) => void;
  onMove: (step: -1 | 1) => void;
  onMark: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const [state, setState] = useDraft(point.state);
  const [note, setNote] = useDraft(point.note);
  const fields = fieldsOf(point);
  const save = (change: Partial<ArcPointFields>) => {
    const next = { ...fields, state: state.trim(), note: note.trim(), ...change };
    if (JSON.stringify(next) !== JSON.stringify(fields)) onSave(next);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : null;
    if (step === null) return;
    event.preventDefault();
    if ((step === -1 && canUp) || (step === 1 && canDown)) onMove(step);
  };
  const blurOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur();
  };

  return (
    <tr
      data-point-id={point.id}
      {...(selected ? { 'aria-current': 'true' as const } : {})}
      className="border-b border-border/60 align-top"
      onFocus={onSelect}
      onKeyDown={onKeyDown}
    >
      <th
        scope="row"
        className={cn(
          'relative py-2.5 pr-2 pl-3 text-right text-[0.75rem] font-normal text-muted-foreground tabular-nums',
          // O fio do item ativo fica na primeira casa: na linha da tabela ele viraria uma casa a mais.
          selected &&
            'before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:bg-primary',
        )}
      >
        {number}
      </th>
      <td className="py-1 pr-3">
        <input
          aria-label={t('plot.arcs.stateOf', { number })}
          placeholder={t('plot.arcs.statePlaceholder')}
          className={cn(quietControl, 'mx-0 font-serif')}
          value={state}
          maxLength={200}
          onChange={(event) => {
            setState(event.target.value);
          }}
          onKeyDown={blurOnEnter}
          onBlur={() => {
            save({});
          }}
        />
      </td>
      <td className="py-1 pr-3">
        <select
          aria-label={t('plot.arcs.tensionOf', { number })}
          className={cn(quietSelect, 'mx-0 tabular-nums')}
          value={point.tension}
          disabled={disabled}
          onChange={(event) => {
            save({ tension: Number(event.target.value) });
          }}
        >
          {TENSIONS.map((level) => (
            <option key={level} value={level}>
              {t(`plot.arcs.tensionLevels.t${String(level)}` as 'plot.arcs.tensionLevels.t1')}
            </option>
          ))}
        </select>
      </td>
      <td className="py-2 pr-3">
        {fields.mark ? (
          <MarkCell projectId={projectId} point={point} />
        ) : (
          <Button variant="ghost" size="sm" className="-my-1 -ml-2" onClick={onMark}>
            {t('plot.arcs.changeMark')}
          </Button>
        )}
      </td>
      <td className="py-1 pr-2">
        <input
          aria-label={t('plot.arcs.noteOf', { number })}
          placeholder={t('plot.arcs.notePlaceholder')}
          className={cn(quietControl, 'mx-0 text-[0.875rem] text-muted-foreground')}
          value={note}
          maxLength={2000}
          onChange={(event) => {
            setNote(event.target.value);
          }}
          onKeyDown={blurOnEnter}
          onBlur={() => {
            save({});
          }}
        />
      </td>
      <td className="py-1 pr-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground"
              aria-label={t('plot.arcs.pointActions', { number })}
            >
              <EllipsisVertical aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={!canUp}
              onSelect={() => {
                onMove(-1);
              }}
            >
              {t('plot.arcs.moveUp')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canDown}
              onSelect={() => {
                onMove(1);
              }}
            >
              {t('plot.arcs.moveDown')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onMark}>{t('plot.arcs.changeMark')}</DropdownMenuItem>
            <DropdownMenuItem
              disabled={!fields.mark}
              onSelect={() => {
                onSave({ ...fields, mark: null });
              }}
            >
              {t('plot.arcs.removeMark')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete}>{t('plot.arcs.deletePoint')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  );
}

function NewPointForm({
  pending,
  onAdd,
}: {
  pending: boolean;
  onAdd: (fields: ArcPointFields, done: () => void) => void;
}) {
  const { t } = useTranslation();
  const ids = { state: useId(), tension: useId() };
  const [state, setState] = useState('');
  const [tension, setTension] = useState(3);
  return (
    <form
      aria-label={t('plot.arcs.newPoint')}
      className="flex flex-wrap items-end gap-x-4 gap-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        onAdd({ state: state.trim(), tension, note: '', mark: null }, () => {
          setState('');
        });
      }}
    >
      <div className="flex min-w-56 flex-1 flex-col gap-1">
        <label htmlFor={ids.state} className="text-[0.8125rem] text-muted-foreground">
          {t('plot.arcs.state')}
        </label>
        <input
          id={ids.state}
          placeholder={t('plot.arcs.statePlaceholder')}
          className="h-8 rounded-sm border border-input bg-background px-2 font-serif text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
          value={state}
          maxLength={200}
          onChange={(event) => {
            setState(event.target.value);
          }}
        />
      </div>
      <div className="flex w-40 flex-col gap-1">
        <label htmlFor={ids.tension} className="text-[0.8125rem] text-muted-foreground">
          {t('plot.arcs.tension')}
        </label>
        <select
          id={ids.tension}
          className="enredo-select h-8 cursor-pointer rounded-sm border border-input bg-background pr-7 pl-2 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={tension}
          onChange={(event) => {
            setTension(Number(event.target.value));
          }}
        >
          {TENSIONS.map((level) => (
            <option key={level} value={level}>
              {t(`plot.arcs.tensionLevels.t${String(level)}` as 'plot.arcs.tensionLevels.t1')}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        <Plus aria-hidden="true" />
        {t('plot.arcs.addPoint')}
      </Button>
    </form>
  );
}

interface DeletedPoint {
  fields: ArcPointFields;
  index: number;
  number: number;
}

function ArcView({
  projectId,
  arc,
  onDeleted,
}: {
  projectId: string;
  arc: PlotArc;
  onDeleted: (arc: PlotArc) => void;
}) {
  const { t } = useTranslation();
  const id = arc.id;
  const [draft, setDraft] = useState({ name: arc.name, description: arc.description });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [marking, setMarking] = useState<ArcPoint | null>(null);
  const [deletedPoint, setDeletedPoint] = useState<DeletedPoint | null>(null);
  const focusAfter = useRef<string | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const update = useArcMutation(projectId, id, (fields: ArcFields) =>
    commands.arcUpdate(projectId, id, fields),
  );
  const add = useArcMutation(
    projectId,
    id,
    (input: { fields: ArcPointFields; index: number | null }) =>
      commands.arcPointAdd(projectId, id, input.fields, input.index),
  );
  const savePoint = useArcMutation(projectId, id, (input: { id: string; fields: ArcPointFields }) =>
    commands.arcPointUpdate(projectId, input.id, input.fields),
  );
  const movePoint = useArcMutation(projectId, id, (input: { id: string; index: number }) =>
    commands.arcPointMove(projectId, input.id, input.index),
  );
  const deletePoint = useArcMutation(projectId, id, (pointId: string) =>
    commands.arcPointDelete(projectId, pointId),
  );
  const remove = usePlotMutation(projectId, () => commands.arcDelete(projectId, id));

  useEffect(() => {
    const pointId = focusAfter.current;
    if (!pointId) return;
    focusAfter.current = null;
    tableRef.current
      ?.querySelector<HTMLElement>(`[data-point-id="${CSS.escape(pointId)}"] input`)
      ?.focus();
  }, [arc.points]);

  const fields = arcFieldsOf(arc);
  const saveHeader = () => {
    const name = draft.name.trim();
    if (name === '') {
      setDraft({ ...draft, name: arc.name });
      return;
    }
    if (name !== arc.name || draft.description.trim() !== arc.description) {
      update.mutate({ ...fields, name, description: draft.description.trim() });
    }
  };
  const subject = subjectOf(arc);
  const tensions = arc.points.map((point) => point.tension);
  const first = tensions[0];
  const last = tensions[tensions.length - 1];
  const error =
    update.error ??
    add.error ??
    savePoint.error ??
    movePoint.error ??
    deletePoint.error ??
    remove.error;
  const markIndex = marking ? arc.points.findIndex((point) => point.id === marking.id) : -1;

  return (
    <article
      aria-label={arc.name}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-7 overflow-y-auto px-8 pt-6 pb-12"
    >
      <header className="flex max-w-[52rem] gap-4">
        {arc.thread ? (
          <span
            aria-hidden="true"
            className={cn('w-1 shrink-0 self-stretch rounded-[1px]', toneClass(arc.thread.tone))}
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <input
            aria-label={t('plot.arcs.name')}
            className={cn(
              quietControl,
              'py-0 font-serif text-[1.5rem] leading-tight font-semibold tracking-[-0.01em]',
            )}
            value={draft.name}
            maxLength={120}
            onChange={(event) => {
              setDraft({ ...draft, name: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            onBlur={saveHeader}
          />
          <input
            aria-label={t('plot.arcs.description')}
            placeholder={t('plot.arcs.descriptionPlaceholder')}
            className={cn(quietControl, 'text-[0.875rem] text-muted-foreground')}
            value={draft.description}
            maxLength={4000}
            onChange={(event) => {
              setDraft({ ...draft, description: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            onBlur={saveHeader}
          />
          <div className="flex flex-wrap items-baseline gap-x-2 text-[0.8125rem]">
            <span className="text-muted-foreground">{t('plot.arcs.subject')}</span>
            <select
              aria-label={t('plot.arcs.subject')}
              className={cn(quietSelect, 'mx-0 w-auto max-w-80')}
              value={subject}
              onChange={(event) => {
                update.mutate({ ...fields, ...subjectFields(event.target.value) });
              }}
            >
              {subject === '' ? (
                <option value="" disabled>
                  {t('plot.arcs.noSubject')}
                </option>
              ) : null}
              <SubjectOptions projectId={projectId} />
            </select>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0"
          disabled={remove.isPending}
          onClick={() => {
            remove.mutate(undefined, {
              onSuccess: () => {
                onDeleted(arc);
              },
            });
          }}
        >
          <Trash2 aria-hidden="true" />
          {t('plot.arcs.delete')}
        </Button>
      </header>

      {error ? <ErrorState error={error} title={t('plot.arcs.saveError')} /> : null}

      <section aria-labelledby="arco-tensao" className="flex max-w-full flex-col gap-2">
        <div className="flex items-end justify-between gap-4 border-b border-foreground/70 pb-1.5">
          <h2 id="arco-tensao" className={versal}>
            {t('plot.arcs.tensionLine')}
          </h2>
        </div>
        {first !== undefined && last !== undefined ? (
          <>
            <TensionChart
              points={arc.points}
              tone={arc.thread?.tone ?? null}
              selectedId={selectedId}
              label={t('plot.arcs.chartLabel', {
                name: arc.name,
                count: arc.points.length,
                first,
                last,
              })}
            />
            <p className="max-w-[52rem] text-[0.75rem] text-muted-foreground">
              {t('plot.arcs.bookOrderHint')}
            </p>
          </>
        ) : (
          <p className="text-[0.8125rem] text-muted-foreground">{t('plot.arcs.chartEmpty')}</p>
        )}
      </section>

      <section aria-labelledby="arco-pontos" className="flex max-w-[64rem] flex-col gap-3">
        <div className="flex items-end justify-between gap-4 border-b border-foreground/70 pb-1.5">
          <h2 id="arco-pontos" className={versal}>
            {t('plot.arcs.points')}
          </h2>
          <span className="text-[0.75rem] text-muted-foreground">{t('plot.arcs.reorderHint')}</span>
        </div>
        {deletedPoint ? (
          <UndoNotice
            message={t('plot.arcs.pointDeleted', { number: deletedPoint.number })}
            undoLabel={t('plot.arcs.undo')}
            onUndo={() => {
              add.mutate(
                { fields: deletedPoint.fields, index: deletedPoint.index },
                {
                  onSuccess: () => {
                    setDeletedPoint(null);
                  },
                },
              );
            }}
            onDismiss={() => {
              setDeletedPoint(null);
            }}
          />
        ) : null}
        {arc.points.length > 0 ? (
          <div className="max-w-full overflow-x-auto">
            <table
              ref={tableRef}
              aria-labelledby="arco-pontos"
              className="w-full min-w-[44rem] table-fixed text-left"
            >
              <colgroup>
                <col className="w-10" />
                <col className="w-[26%]" />
                <col className="w-36" />
                <col className="w-[22%]" />
                <col />
                <col className="w-10" />
              </colgroup>
              <thead>
                <tr className="border-b border-border text-[0.75rem] text-muted-foreground">
                  <th scope="col" className="py-1.5 pr-2 pl-3 text-right font-normal">
                    {t('plot.arcs.number')}
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-normal">
                    {t('plot.arcs.state')}
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-normal">
                    {t('plot.arcs.tension')}
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-normal">
                    {t('plot.arcs.mark')}
                  </th>
                  <th scope="col" className="py-1.5 pr-2 font-normal">
                    {t('plot.arcs.note')}
                  </th>
                  <th scope="col" className="py-1.5 pr-2 font-normal">
                    <span className="sr-only">{t('plot.arcs.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {arc.points.map((point, index) => (
                  <PointRow
                    key={point.id}
                    projectId={projectId}
                    point={point}
                    number={index + 1}
                    selected={point.id === selectedId}
                    canUp={canStep(arc.points, index, -1)}
                    canDown={canStep(arc.points, index, 1)}
                    disabled={savePoint.isPending}
                    onSelect={() => {
                      setSelectedId(point.id);
                    }}
                    onSave={(next) => {
                      savePoint.mutate({ id: point.id, fields: next });
                    }}
                    onMove={(step) => {
                      focusAfter.current = point.id;
                      movePoint.mutate({ id: point.id, index: index + step });
                    }}
                    onMark={() => {
                      savePoint.reset();
                      setMarking(point);
                    }}
                    onDelete={() => {
                      deletePoint.mutate(point.id, {
                        onSuccess: () => {
                          setDeletedPoint({ fields: fieldsOf(point), index, number: index + 1 });
                        },
                      });
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="border-t border-border pt-3">
          <NewPointForm
            pending={add.isPending}
            onAdd={(next, done) => {
              add.mutate(
                { fields: next, index: null },
                {
                  onSuccess: () => {
                    done();
                  },
                },
              );
            }}
          />
        </div>
      </section>

      <MarkDialog
        projectId={projectId}
        point={marking}
        number={markIndex + 1}
        pending={savePoint.isPending}
        error={marking ? savePoint.error : null}
        onSave={(mark: ArcMark) => {
          if (!marking) return;
          savePoint.mutate(
            { id: marking.id, fields: { ...fieldsOf(marking), mark } },
            {
              onSuccess: () => {
                setMarking(null);
              },
            },
          );
        }}
        onClose={() => {
          setMarking(null);
        }}
      />
    </article>
  );
}

function SelectedArc({
  projectId,
  arcId,
  onDeleted,
}: {
  projectId: string;
  arcId: string;
  onDeleted: (arc: PlotArc) => void;
}) {
  const { t } = useTranslation();
  const arc = useArc(projectId, arcId);
  if (arc.isError) {
    return (
      <div className="p-8">
        <ErrorState
          error={arc.error}
          title={t('plot.arcs.loadError')}
          onRetry={() => {
            void arc.refetch();
          }}
        />
      </div>
    );
  }
  if (!arc.data) return <LoadingState className="p-8" label={t('plot.arcs.loading')} />;
  return <ArcView key={arc.data.id} projectId={projectId} arc={arc.data} onDeleted={onDeleted} />;
}

function subjectLabel(arc: ArcSummary): string {
  return arc.entity?.name ?? arc.thread?.name ?? '';
}

/**
 * Arcos: a lista numa coluna estreita e o arco escolhido com a linha de
 * tensão ao longo do livro e a tabela dos pontos logo abaixo.
 */
export function ArcsPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/plot/arcs' });
  const search = useSearch({ from: '/projects/$projectId/plot/arcs' });
  const navigate = useNavigate({ from: '/projects/$projectId/plot/arcs' });
  const arcs = useArcs(projectId);
  const entities = useAllEntities(projectId).data ?? [];
  const categories = useCategories(projectId).data ?? [];
  const threads = useThreads(projectId).data ?? [];
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState('');
  const [deleted, setDeleted] = useState<PlotArc | null>(null);
  const create = usePlotMutation(projectId, (input: { name: string; subject: string }) =>
    commands.arcCreate(projectId, {
      name: input.name,
      description: '',
      ...subjectFields(input.subject),
    }),
  );
  const restore = usePlotMutation(projectId, (id: string) => commands.arcRestore(projectId, id));

  const character = entities.find(
    (entity) =>
      categories.find((category) => category.id === entity.categoryId)?.group === 'characters',
  );
  const fallback = character
    ? `entity:${character.id}`
    : threads[0]
      ? `thread:${threads[0].id}`
      : entities[0]
        ? `entity:${entities[0].id}`
        : '';
  const chosen = subject !== '' ? subject : fallback;
  const selectedId = arcs.data?.some((arc) => arc.id === search.arc)
    ? search.arc
    : arcs.data?.[0]?.id;
  const selectArc = (id: string | undefined) => {
    void navigate({ search: id === undefined ? {} : { arc: id } });
  };

  return (
    <div className="flex h-full flex-col">
      <PlotNav projectId={projectId} />
      {arcs.isError ? (
        <div className="p-10">
          <ErrorState
            error={arcs.error}
            title={t('plot.arcs.loadError')}
            onRetry={() => {
              void arcs.refetch();
            }}
          />
        </div>
      ) : !arcs.data ? (
        <LoadingState className="p-10" label={t('plot.arcs.loading')} />
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex w-56 shrink-0 flex-col border-r border-border">
            <div className="px-4 pt-5 pb-3">
              <Button
                disabled={fallback === ''}
                {...(fallback === '' ? { 'aria-describedby': 'arcos-sem-assunto' } : {})}
                onClick={() => {
                  create.reset();
                  setSubject('');
                  setCreating(true);
                }}
              >
                <Plus aria-hidden="true" />
                {t('plot.arcs.new')}
              </Button>
            </div>
            {arcs.data.length === 0 ? (
              <div className="flex flex-col gap-1.5 px-4">
                <p className="font-serif text-foreground">{t('plot.arcs.empty')}</p>
                <p className="text-[0.8125rem] text-muted-foreground">{t('plot.arcs.emptyHint')}</p>
                {fallback === '' ? (
                  <p id="arcos-sem-assunto" className="text-[0.8125rem] text-muted-foreground">
                    {t('plot.arcs.noSubjects')}
                  </p>
                ) : null}
              </div>
            ) : (
              <ul aria-label={t('plot.arcs.listLabel')} className="flex flex-col overflow-y-auto">
                {arcs.data.map((arc) => (
                  <li key={arc.id}>
                    <button
                      type="button"
                      {...(arc.id === selectedId ? { 'aria-current': 'true' as const } : {})}
                      className={cn(
                        'relative flex w-full flex-col gap-0.5 border-b border-border/60 px-4 py-2 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                        rowActive,
                      )}
                      onClick={() => {
                        selectArc(arc.id);
                      }}
                    >
                      <span className="font-serif text-[0.9375rem] leading-snug break-words text-foreground">
                        {arc.name}
                      </span>
                      <span className="text-[0.75rem] break-words text-muted-foreground">
                        {subjectLabel(arc) !== ''
                          ? `${subjectLabel(arc)} · ${t('plot.arcs.pointCount', { count: arc.pointCount })}`
                          : t('plot.arcs.pointCount', { count: arc.pointCount })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {deleted ? (
              <div className="px-8 pt-5">
                <UndoNotice
                  message={t('plot.arcs.deleted', { name: deleted.name })}
                  undoLabel={t('plot.arcs.undo')}
                  onUndo={() => {
                    restore.mutate(deleted.id, {
                      onSuccess: () => {
                        setDeleted(null);
                        selectArc(deleted.id);
                      },
                    });
                  }}
                  onDismiss={() => {
                    setDeleted(null);
                  }}
                />
              </div>
            ) : null}
            {selectedId ? (
              <SelectedArc
                key={selectedId}
                projectId={projectId}
                arcId={selectedId}
                onDeleted={(arc) => {
                  setDeleted(arc);
                  selectArc(undefined);
                }}
              />
            ) : null}
          </div>
        </div>
      )}
      <NameDialog
        open={creating}
        title={t('plot.arcs.newTitle')}
        label={t('plot.arcs.name')}
        submitLabel={t('plot.arcs.create')}
        pendingLabel={t('plot.arcs.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('plot.arcs.saveError')}
        onSubmit={(name) => {
          if (chosen === '') return;
          create.mutate(
            { name, subject: chosen },
            {
              onSuccess: (arc) => {
                setCreating(false);
                selectArc(arc.id);
              },
            },
          );
        }}
        onClose={() => {
          setCreating(false);
        }}
      >
        <Field label={t('plot.arcs.subject')}>
          {(control) => (
            <Select
              {...control}
              value={chosen}
              onChange={(event) => {
                setSubject(event.target.value);
              }}
            >
              <SubjectOptions projectId={projectId} />
            </Select>
          )}
        </Field>
      </NameDialog>
    </div>
  );
}
