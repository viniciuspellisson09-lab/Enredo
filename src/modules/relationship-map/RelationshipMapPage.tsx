import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Pin, PinOff, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NameDialog } from '@/modules/sheets/NameDialog';
import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import {
  useRelationshipAnchors,
  useRelationshipTypes,
} from '@/modules/sheets/relationship-queries';
import {
  commands,
  type Category,
  type MapNode,
  type MapPin,
  type MapQuery,
  type RelationshipGraph,
  type RelationshipType,
  type SavedMap,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { layoutMap } from './layout';
import { MapGraph } from './MapGraph';
import {
  BIG_MAP,
  DEFAULT_QUERY,
  busiest,
  isChosen,
  matchesName,
  phraseFor,
  toggled,
} from './map-view';
import {
  useDeleteSavedMap,
  useRelationshipGraph,
  useSavedMap,
  useSavedMapMutation,
  useSavedMaps,
} from './queries';

const versal = 'text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase';
const sheetLinkClass =
  'rounded-sm font-serif break-words text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring';

/** Link para a ficha, em Personagens ou no Mundo. */
function SheetLink({
  node,
  categories,
  className,
  onFocus,
}: {
  node: MapNode;
  categories: readonly Category[];
  className?: string;
  onFocus?: () => void;
}) {
  const group = categories.find((category) => category.id === node.categoryId)?.group;
  const props = {
    className: cn(sheetLinkClass, className),
    'data-map-node': node.id,
    ...(onFocus ? { onFocus } : {}),
  };
  return group === 'characters' ? (
    <Link from="/projects/$projectId" to="./characters" search={{ entity: node.id }} {...props}>
      {node.name}
    </Link>
  ) : (
    <Link
      from="/projects/$projectId"
      to="./world"
      search={{ category: node.categoryId, entity: node.id }}
      {...props}
    >
      {node.name}
    </Link>
  );
}

function CheckList({
  legend,
  allLabel,
  items,
  chosen,
  onToggle,
}: {
  legend: string;
  allLabel: string;
  items: { id: string; name: string }[];
  chosen: readonly string[];
  onToggle: (id: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="flex w-full items-baseline justify-between pb-1 text-[0.8125rem] text-muted-foreground">
        {legend}
        {chosen.length === 0 ? <span className="text-[0.75rem]">{allLabel}</span> : null}
      </legend>
      {items.map((item) => (
        <label
          key={item.id}
          className="flex items-center gap-2 py-0.5 text-[0.8125rem] text-foreground"
        >
          <input
            type="checkbox"
            className="size-3.5 accent-primary"
            checked={isChosen(chosen, item.id)}
            onChange={() => {
              onToggle(item.id);
            }}
          />
          <span className="min-w-0 break-words">{item.name}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Filters({
  projectId,
  query,
  disabled,
  onChange,
}: {
  projectId: string;
  query: MapQuery;
  disabled: boolean;
  onChange: (next: MapQuery) => void;
}) {
  const { t } = useTranslation();
  const ids = { center: useId(), until: useId() };
  const entities = useAllEntities(projectId).data ?? [];
  const categories = (useCategories(projectId).data ?? []).filter((category) => !category.hidden);
  const types = (useRelationshipTypes(projectId).data ?? []).filter(
    (type) => !type.hidden || type.relationshipCount > 0,
  );
  const anchors = useRelationshipAnchors(projectId, true).data ?? [];
  const chapters = anchors.filter((anchor) => anchor.nodeKind === 'chapter');
  const books = [...new Set(chapters.map((chapter) => chapter.group))];
  const set = (change: Partial<MapQuery>) => {
    onChange({ ...query, ...change });
  };

  return (
    <form
      aria-label={t('relationshipMap.filters')}
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <fieldset disabled={disabled} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.center} className="text-[0.8125rem] text-muted-foreground">
            {t('relationshipMap.center')}
          </label>
          <select
            id={ids.center}
            className={cn(quietSelect, 'mx-0 border-border font-serif')}
            value={query.centerId ?? ''}
            onChange={(event) => {
              set({ centerId: event.target.value === '' ? null : event.target.value });
            }}
          >
            <option value="">{t('relationshipMap.noCenter')}</option>
            {entities.map((entity) => (
              <option key={entity.id} value={entity.id}>
                {entity.name}
              </option>
            ))}
          </select>
        </div>
        {query.centerId !== null ? (
          <fieldset className="flex flex-col gap-1">
            <legend className="pb-1 text-[0.8125rem] text-muted-foreground">
              {t('relationshipMap.distance')}
            </legend>
            {([1, 2] as const).map((distance) => (
              <label key={distance} className="flex items-center gap-2 text-[0.8125rem]">
                <input
                  type="radio"
                  name="distancia"
                  className="size-3.5 accent-primary"
                  checked={query.distance === distance}
                  onChange={() => {
                    set({ distance });
                  }}
                />
                {t(
                  `relationshipMap.distances.d${String(distance)}` as 'relationshipMap.distances.d1',
                )}
              </label>
            ))}
          </fieldset>
        ) : null}
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.until} className="text-[0.8125rem] text-muted-foreground">
            {t('relationshipMap.until')}
          </label>
          <select
            id={ids.until}
            aria-describedby={`${ids.until}-dica`}
            className={cn(quietSelect, 'mx-0 border-border')}
            value={query.untilNodeId ?? ''}
            onChange={(event) => {
              set({ untilNodeId: event.target.value === '' ? null : event.target.value });
            }}
          >
            <option value="">{t('relationshipMap.untilNone')}</option>
            {books.map((book) => (
              <optgroup key={book} label={book}>
                {chapters
                  .filter((chapter) => chapter.group === book)
                  .map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>
                      {chapter.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <p id={`${ids.until}-dica`} className="text-[0.75rem] text-muted-foreground">
            {t('relationshipMap.untilHint')}
          </p>
        </div>
        <CheckList
          legend={t('relationshipMap.categories')}
          allLabel={t('relationshipMap.all')}
          items={categories}
          chosen={query.categoryIds}
          onToggle={(id) => {
            set({
              categoryIds: toggled(
                query.categoryIds,
                categories.map((category) => category.id),
                id,
              ),
            });
          }}
        />
        <CheckList
          legend={t('relationshipMap.types')}
          allLabel={t('relationshipMap.allTypes')}
          items={types}
          chosen={query.typeIds}
          onToggle={(id) => {
            set({
              typeIds: toggled(
                query.typeIds,
                types.map((type) => type.id),
                id,
              ),
            });
          }}
        />
      </fieldset>
    </form>
  );
}

function SidePanel({
  graph,
  types,
  categories,
  selectedId,
  pins,
  pending,
  onSelect,
  onTogglePin,
  onCenter,
}: {
  graph: RelationshipGraph;
  types: readonly RelationshipType[];
  categories: readonly Category[];
  selectedId: string | null;
  pins: ReadonlySet<string>;
  pending: boolean;
  onSelect: (id: string) => void;
  onTogglePin: (id: string) => void;
  onCenter: (id: string) => void;
}) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLUListElement>(null);
  const selected = graph.nodes.find((node) => node.id === selectedId) ?? null;
  const nameOf = new Map(graph.nodes.map((node) => [node.id, node]));
  const typeOf = new Map(types.map((type) => [type.id, type]));
  const links = selected
    ? graph.edges.filter((edge) => edge.sourceId === selected.id || edge.targetId === selected.id)
    : [];
  const stepOf = (node: MapNode) =>
    node.distance === null
      ? null
      : t(`relationshipMap.steps.s${String(node.distance)}` as 'relationshipMap.steps.s0');
  const goTo = (id: string) => {
    onSelect(id);
    listRef.current?.querySelector<HTMLElement>(`[data-map-node="${CSS.escape(id)}"]`)?.focus();
  };

  return (
    <aside
      aria-label={t('relationshipMap.nodes')}
      className="flex w-64 shrink-0 flex-col border-l border-border xl:w-72"
    >
      {/* Altura fixa: escolher outra ficha não empurra a lista (nem o clique). */}
      <div className="h-[42%] shrink-0 overflow-y-auto border-b border-border">
        {selected ? (
          <section
            aria-labelledby="mapa-selecionada"
            className="flex flex-col gap-2 px-4 pt-4 pb-4"
          >
            <h2 id="mapa-selecionada" className="sr-only">
              {t('relationshipMap.selected')}
            </h2>
            <p className="font-serif text-[1.0625rem] leading-snug font-semibold break-words">
              {selected.name}
            </p>
            <div className="flex flex-wrap gap-x-1 gap-y-1">
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2"
                disabled={pending}
                onClick={() => {
                  onTogglePin(selected.id);
                }}
              >
                {pins.has(selected.id) ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
                {pins.has(selected.id) ? t('relationshipMap.unpin') : t('relationshipMap.pin')}
              </Button>
              {selected.id !== graph.centerId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onCenter(selected.id);
                  }}
                >
                  {t('relationshipMap.makeCenter')}
                </Button>
              ) : null}
            </div>
            <h3 className={cn(versal, 'border-b border-foreground/70 pb-1')}>
              {t('relationshipMap.connections', { name: selected.name })}
            </h3>
            {links.length === 0 ? (
              <p className="text-[0.8125rem] text-muted-foreground">
                {t('relationshipMap.noConnections')}
              </p>
            ) : (
              <ul aria-label={t('relationshipMap.connections', { name: selected.name })}>
                {links.map((edge) => {
                  const otherId = edge.sourceId === selected.id ? edge.targetId : edge.sourceId;
                  const other = nameOf.get(otherId);
                  if (!other) return null;
                  return (
                    <li key={edge.id} className="border-b border-border/60 py-1.5 text-[0.8125rem]">
                      <span className="text-muted-foreground">
                        {phraseFor(typeOf.get(edge.typeId), edge, selected.id)}{' '}
                      </span>
                      <button
                        type="button"
                        aria-label={t('relationshipMap.goTo', { name: other.name })}
                        className="rounded-sm font-serif text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => {
                          goTo(other.id);
                        }}
                      >
                        {other.name}
                      </button>
                      {edge.state !== '' ? (
                        <span className="block text-[0.75rem] text-muted-foreground">
                          {edge.state}
                          {edge.intensity !== null ? ` · ${String(edge.intensity)}/5` : ''}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <p className="px-4 pt-4 text-[0.8125rem] text-muted-foreground">
            {t('relationshipMap.pickHint')}
          </p>
        )}
      </div>
      <section
        aria-labelledby="mapa-fichas"
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4 pt-4 pb-8"
      >
        <h2 id="mapa-fichas" className={cn(versal, 'border-b border-foreground/70 pb-1')}>
          {t('relationshipMap.nodes')}{' '}
          <span className="font-normal text-muted-foreground tabular-nums">
            {graph.nodes.length}
          </span>
        </h2>
        <p className="text-[0.75rem] text-muted-foreground">{t('relationshipMap.nodesHint')}</p>
        <ul ref={listRef} aria-labelledby="mapa-fichas" className="flex flex-col">
          {graph.nodes.map((node) => (
            <li
              key={node.id}
              {...(node.id === selectedId ? { 'aria-current': 'true' as const } : {})}
              className="relative flex items-baseline gap-2 border-b border-border/60 py-1.5 pl-2 aria-[current]:before:absolute aria-[current]:before:inset-y-1.5 aria-[current]:before:left-0 aria-[current]:before:w-0.5 aria-[current]:before:bg-primary"
            >
              <SheetLink
                node={node}
                categories={categories}
                className="min-w-0 flex-1"
                onFocus={() => {
                  onSelect(node.id);
                }}
              />
              <span className="shrink-0 text-[0.75rem] text-muted-foreground">
                {[stepOf(node), pins.has(node.id) ? t('relationshipMap.pinned') : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

function MapWorkspace({
  projectId,
  saved,
  initialCenter,
}: {
  projectId: string;
  saved: SavedMap | null;
  initialCenter: string | undefined;
}) {
  const { t } = useTranslation();
  const findId = useId();
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const navigate = useNavigate({ from: '/projects/$projectId/world/map' });
  const savedList = useSavedMaps(projectId).data ?? [];
  const categories = useCategories(projectId).data ?? [];
  const types = useRelationshipTypes(projectId).data ?? [];
  const [draft, setDraft] = useState<MapQuery>(() => ({
    ...DEFAULT_QUERY,
    centerId: initialCenter ?? null,
  }));
  const [localPins, setLocalPins] = useState<MapPin[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [autoCentered, setAutoCentered] = useState(false);

  const query = saved?.query ?? draft;
  const pins = saved?.pins ?? localPins;
  const graph = useRelationshipGraph(projectId, query);
  const update = useSavedMapMutation(projectId, (next: { name: string; query: MapQuery }) =>
    commands.relationshipMapUpdate(projectId, saved?.id ?? '', next.name, next.query),
  );
  const pin = useSavedMapMutation(projectId, (next: MapPin) =>
    commands.relationshipMapPin(projectId, saved?.id ?? '', next),
  );
  const unpin = useSavedMapMutation(projectId, (entityId: string) =>
    commands.relationshipMapUnpin(projectId, saved?.id ?? '', entityId),
  );
  const create = useSavedMapMutation(projectId, (name: string) =>
    commands.relationshipMapCreate(projectId, name, query, localPins),
  );
  const remove = useDeleteSavedMap(projectId);

  // Não calcule o desenho geral se a tela vai abrir diretamente na ficha mais ligada.
  const centerOnOpen =
    !saved &&
    !autoCentered &&
    draft.centerId === null &&
    graph.data &&
    graph.data.nodes.length > BIG_MAP;
  if (centerOnOpen) {
    setAutoCentered(true);
    setDraft({ ...draft, centerId: busiest(graph.data.nodes) });
  }

  const waitingForCenter =
    graph.isPlaceholderData && query.centerId !== null && graph.data.centerId === null;
  const data = centerOnOpen || waitingForCenter ? undefined : graph.data;
  const layout = useMemo(
    () => (data ? layoutMap(data.nodes, data.edges, pins, data.centerId) : null),
    [data, pins],
  );
  const matches = useMemo(
    () =>
      new Set(
        (data?.nodes ?? []).filter((node) => matchesName(node.name, find)).map((node) => node.id),
      ),
    [data, find],
  );
  const selectedId =
    chosen !== null && data?.nodes.some((node) => node.id === chosen)
      ? chosen
      : (data?.centerId ?? null);
  const pinned = new Set(pins.map((item) => item.entityId));

  const change = (next: MapQuery) => {
    if (saved) update.mutate({ name: saved.name, query: next });
    else setDraft(next);
  };
  const setPin = (entityId: string, x: number, y: number) => {
    if (saved) {
      pin.mutate({ entityId, x, y });
      return;
    }
    setLocalPins([...localPins.filter((item) => item.entityId !== entityId), { entityId, x, y }]);
  };
  const togglePin = (entityId: string) => {
    if (pinned.has(entityId)) {
      if (saved) unpin.mutate(entityId);
      else setLocalPins(localPins.filter((item) => item.entityId !== entityId));
      return;
    }
    const place = layout?.positions.get(entityId);
    if (place) setPin(entityId, place.x, place.y);
  };
  const error = update.error ?? pin.error ?? unpin.error;
  const busy = update.isPending || pin.isPending || unpin.isPending;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-end gap-x-6 gap-y-2 border-b border-border px-8 pt-5 pb-3">
        <h1 className="font-serif text-[1.25rem] leading-none font-semibold tracking-[-0.01em]">
          {t('relationshipMap.title')}
        </h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
          <Button
            variant="ghost"
            size="sm"
            className="xl:hidden"
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            onClick={() => {
              setFiltersOpen(!filtersOpen);
            }}
          >
            <SlidersHorizontal aria-hidden="true" />
            {t('relationshipMap.filters')}
          </Button>
          <select
            aria-label={t('relationshipMap.saved')}
            className={cn(quietSelect, 'mx-0 w-auto max-w-72')}
            value={saved?.id ?? ''}
            onChange={(event) => {
              const id = event.target.value;
              void navigate({ search: id === '' ? {} : { map: id } });
            }}
          >
            <option value="">{t('relationshipMap.unsaved')}</option>
            {savedList.map((map) => (
              <option key={map.id} value={map.id}>
                {map.name}
              </option>
            ))}
          </select>
          {saved ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  update.reset();
                  setRenaming(true);
                }}
              >
                {t('relationshipMap.rename')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  remove.reset();
                  setRemoving(true);
                }}
              >
                <Trash2 aria-hidden="true" />
                {t('relationshipMap.delete')}
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                create.reset();
                setSaving(true);
              }}
            >
              {t('relationshipMap.save')}
            </Button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div
          id={filtersId}
          className={cn(
            'w-60 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border px-4 pt-4 pb-8',
            filtersOpen ? 'flex' : 'hidden xl:flex',
          )}
        >
          <Filters projectId={projectId} query={query} disabled={busy} onChange={change} />
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/60 px-6 py-2 text-[0.8125rem]">
            <label htmlFor={findId} className="text-muted-foreground">
              {t('relationshipMap.find')}
            </label>
            <input
              id={findId}
              type="search"
              placeholder={t('relationshipMap.findPlaceholder')}
              className="h-7 w-56 rounded-sm border border-input bg-background px-2 text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
              value={find}
              onChange={(event) => {
                setFind(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                const first = data?.nodes.find((node) => matches.has(node.id));
                if (first) setChosen(first.id);
              }}
            />
            <span role="status" className="text-muted-foreground">
              {find.trim() !== '' ? t('relationshipMap.found', { count: matches.size }) : ''}
            </span>
            <span className="ml-auto text-[0.75rem] text-muted-foreground">
              {t('relationshipMap.dragHint')}
            </span>
          </div>
          {error ? (
            <div className="px-6 pt-3">
              <ErrorState error={error} title={t('relationshipMap.saveError')} />
            </div>
          ) : null}
          {data ? (
            <div className="flex flex-col gap-1 px-6 pt-2 text-[0.75rem] text-muted-foreground empty:hidden">
              {query.centerId !== null && data.centerId === null ? (
                <p>{t('relationshipMap.centerGone')}</p>
              ) : null}
              {autoCentered && !saved && draft.centerId !== null ? (
                <p>{t('relationshipMap.bigMap')}</p>
              ) : null}
              {data.notYet > 0 ? (
                <p>{t('relationshipMap.notYet', { count: data.notYet })}</p>
              ) : null}
              {data.unconnected > 0 ? (
                <p>{t('relationshipMap.unconnected', { count: data.unconnected })}</p>
              ) : null}
            </div>
          ) : null}
          <div className="min-h-0 flex-1 p-4">
            {graph.isError ? (
              <ErrorState
                error={graph.error}
                title={t('relationshipMap.loadError')}
                onRetry={() => {
                  void graph.refetch();
                }}
              />
            ) : !data || !layout ? (
              <LoadingState label={t('relationshipMap.loading')} />
            ) : data.edges.length === 0 ? (
              <div className="flex max-w-md flex-col gap-1.5 pt-6">
                <p className="font-serif text-foreground">{t('relationshipMap.empty')}</p>
                <p className="text-[0.8125rem] text-muted-foreground">
                  {t('relationshipMap.emptyHint')}
                </p>
              </div>
            ) : (
              <MapGraph
                graph={data}
                layout={layout}
                types={types}
                selectedId={selectedId}
                matches={matches}
                label={t('relationshipMap.graphLabel', {
                  nodes: data.nodes.length,
                  edges: data.edges.length,
                })}
                onSelect={setChosen}
                onPin={setPin}
              />
            )}
          </div>
        </div>

        {data && data.nodes.length > 0 ? (
          <SidePanel
            graph={data}
            types={types}
            categories={categories}
            selectedId={selectedId}
            pins={pinned}
            pending={busy}
            onSelect={setChosen}
            onTogglePin={togglePin}
            onCenter={(id) => {
              setChosen(id);
              change({ ...query, centerId: id });
            }}
          />
        ) : null}
      </div>

      <NameDialog
        open={saving}
        title={t('relationshipMap.saveTitle')}
        label={t('relationshipMap.name')}
        submitLabel={t('relationshipMap.create')}
        pendingLabel={t('relationshipMap.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('relationshipMap.saveError')}
        onSubmit={(name) => {
          create.mutate(name, {
            onSuccess: (map) => {
              setSaving(false);
              void navigate({ search: { map: map.id } });
            },
          });
        }}
        onClose={() => {
          setSaving(false);
        }}
      >
        <p className="text-[0.8125rem] text-muted-foreground">{t('relationshipMap.saveHint')}</p>
      </NameDialog>
      {saved ? (
        <>
          <NameDialog
            open={renaming}
            initial={saved.name}
            title={t('relationshipMap.renameTitle')}
            label={t('relationshipMap.name')}
            submitLabel={t('relationshipMap.renameSave')}
            pendingLabel={t('relationshipMap.creating')}
            pending={update.isPending}
            error={update.error}
            errorTitle={t('relationshipMap.saveError')}
            onSubmit={(name) => {
              update.mutate(
                { name, query: saved.query },
                {
                  onSuccess: () => {
                    setRenaming(false);
                  },
                },
              );
            }}
            onClose={() => {
              setRenaming(false);
            }}
          />
          <ConfirmDialog
            open={removing}
            title={t('relationshipMap.deleteTitle', { name: saved.name })}
            description={t('relationshipMap.deleteHint')}
            confirmLabel={t('relationshipMap.deleteConfirm')}
            pendingLabel={t('relationshipMap.deleting')}
            errorTitle={t('relationshipMap.saveError')}
            pending={remove.isPending}
            error={remove.error}
            onConfirm={() => {
              remove.mutate(saved.id, {
                onSuccess: () => {
                  setRemoving(false);
                  void navigate({ search: {} });
                },
              });
            }}
            onClose={() => {
              setRemoving(false);
            }}
          />
        </>
      ) : null}
    </div>
  );
}

/**
 * Mapa de relações: os filtros à esquerda, o desenho no meio e a lista das
 * fichas (o mesmo mapa em texto, pelo teclado) à direita.
 */
export function RelationshipMapPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/world/map' });
  const search = useSearch({ from: '/projects/$projectId/world/map' });
  const saved = useSavedMap(projectId, search.map);

  if (search.map !== undefined && saved.isError) {
    return (
      <div className="p-10">
        <ErrorState
          error={saved.error}
          title={t('relationshipMap.loadError')}
          onRetry={() => {
            void saved.refetch();
          }}
        />
      </div>
    );
  }
  if (search.map !== undefined && !saved.data) {
    return <LoadingState className="p-10" label={t('relationshipMap.loading')} />;
  }
  return (
    <MapWorkspace
      key={`${search.map ?? ''}:${search.center ?? ''}`}
      projectId={projectId}
      saved={search.map !== undefined ? (saved.data ?? null) : null}
      initialCenter={search.center}
    />
  );
}
