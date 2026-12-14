import { Plus } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { EntitySheet, EntitySummary } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ErrorState } from '@/shared/ui/states';

import { matchesFilter } from './filter';
import { useCreateEntity } from './queries';

function CreateEntityForm({
  projectId,
  categoryId,
  onCreated,
  onCancel,
}: {
  projectId: string;
  categoryId: string;
  onCreated: (sheet: EntitySheet) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const create = useCreateEntity(projectId);
  const [name, setName] = useState('');
  return (
    <form
      className="flex flex-col gap-2 border-b border-border px-4 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() === '') return;
        create.mutate({ categoryId, name }, { onSuccess: onCreated });
      }}
    >
      <input
        autoFocus
        aria-label={t('sheets.createLabel')}
        placeholder={t('sheets.createPlaceholder')}
        className="h-8 w-full rounded-sm border border-input bg-background px-2 font-serif text-[0.9375rem] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
      />
      <div className="flex justify-end gap-1">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('states.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={create.isPending || name.trim() === ''}>
          {t('sheets.createSubmit')}
        </Button>
      </div>
      {create.isError ? <ErrorState error={create.error} title={t('sheets.saveError')} /> : null}
    </form>
  );
}

/**
 * Uma ficha da lista. Só redesenha quando a ficha ou a seleção mudam: abrir
 * uma ficha numa lista de 1.000 não redesenha as outras 999.
 */
const EntityRow = memo(
  function EntityRow({
    entity,
    selected,
    onSelect,
    renderItem,
  }: {
    entity: EntitySummary;
    selected: boolean;
    onSelect: (id: string) => void;
    renderItem: (entity: EntitySummary) => ReactNode;
  }) {
    return (
      <li className="[contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]">
        <button
          type="button"
          aria-current={selected ? 'true' : undefined}
          className={cn(
            'relative flex w-full flex-col items-start gap-0.5 px-4 py-2 text-left outline-none',
            'transition-colors hover:bg-accent/60 focus-visible:bg-accent',
            selected &&
              'bg-accent before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:bg-primary',
          )}
          onClick={() => {
            onSelect(entity.id);
          }}
        >
          {renderItem(entity)}
        </button>
      </li>
    );
  },
  (before, after) => before.entity === after.entity && before.selected === after.selected,
);

/**
 * Coluna com as fichas de uma categoria: filtro, "Nova ficha" e a lista.
 * `renderItem` decide como cada ficha aparece (o elenco mostra apelidos e
 * resumo; o atlas, só o nome e o resumo curto) e deve depender só da ficha
 * recebida, porque as linhas não redesenham quando ele muda.
 */
export function EntityIndex({
  projectId,
  categoryId,
  title,
  entities,
  selectedId,
  onSelect,
  onCreated,
  renderItem,
  empty,
  className,
}: {
  projectId: string;
  categoryId: string;
  title: string;
  entities: EntitySummary[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onCreated: (sheet: EntitySheet) => void;
  renderItem: (entity: EntitySummary) => ReactNode;
  empty: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const shown = entities.filter((entity) => matchesFilter(entity, filter));
  const listId = `lista-${categoryId}`;
  // As linhas guardam um `onSelect` fixo que chama sempre o mais recente.
  const latestSelect = useRef(onSelect);
  useEffect(() => {
    latestSelect.current = onSelect;
  });
  const selectRow = useCallback((id: string) => {
    latestSelect.current(id);
  }, []);

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex items-end justify-between gap-3 px-4 pt-5 pb-3">
        <div className="min-w-0">
          <h2
            id={`${listId}-titulo`}
            className="font-serif text-[1.125rem] leading-tight font-semibold"
          >
            {title}
          </h2>
          <p className="text-[0.75rem] text-muted-foreground tabular-nums">
            {t('sheets.count', { count: entities.length })}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={creating}
          onClick={() => {
            setCreating(true);
          }}
        >
          <Plus aria-hidden="true" />
          {t('sheets.create')}
        </Button>
      </div>
      {creating ? (
        <CreateEntityForm
          projectId={projectId}
          categoryId={categoryId}
          onCreated={(sheet) => {
            setCreating(false);
            setFilter('');
            onCreated(sheet);
          }}
          onCancel={() => {
            setCreating(false);
          }}
        />
      ) : null}
      {entities.length > 0 ? (
        <div className="border-y border-border px-4 py-2">
          <input
            type="search"
            aria-label={t('sheets.filterLabel')}
            placeholder={t('sheets.filterPlaceholder')}
            className="h-7 w-full bg-transparent text-[0.8125rem] outline-none placeholder:text-muted-foreground/80"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
            }}
          />
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {entities.length === 0 ? (
          <div className="px-4 py-6">{empty}</div>
        ) : shown.length === 0 ? (
          <p className="px-4 py-6 text-[0.8125rem] text-muted-foreground">
            {t('sheets.noMatches')}
          </p>
        ) : (
          <ul aria-labelledby={`${listId}-titulo`} className="flex flex-col py-1">
            {shown.map((entity) => (
              <EntityRow
                key={entity.id}
                entity={entity}
                selected={entity.id === selectedId}
                onSelect={selectRow}
                renderItem={renderItem}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
