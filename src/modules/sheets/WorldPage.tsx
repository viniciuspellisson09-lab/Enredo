import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import type { Category } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { EntityIndex } from './EntityIndex';
import { useCategories, useEntities } from './queries';
import { NoCategories, SetupLink } from './SetupLink';
import { SheetPane } from './SheetPane';
import { worldIndex } from './world-groups';

/** Índice de categorias como o de um atlas: grupos, nomes e contagens. */
function CategoryIndex({
  projectId,
  categories,
  selectedId,
  onSelect,
}: {
  projectId: string;
  categories: Category[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('world.categoriesLabel')}
      className="flex w-44 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-sidebar/50 px-4 pt-5 pb-8 lg:w-56"
    >
      <div className="flex flex-col gap-1">
        <h1 className="font-serif text-[1.125rem] leading-tight font-semibold">
          {t('world.title')}
        </h1>
        <Link
          to="/projects/$projectId/world/map"
          params={{ projectId }}
          className="self-start rounded-sm text-[0.8125rem] text-muted-foreground underline decoration-border underline-offset-4 outline-none hover:text-foreground hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('relationshipMap.open')}
        </Link>
      </div>
      {worldIndex(categories).map(({ group, items }) => (
        <div key={group} className="flex flex-col gap-1">
          <h2 className="text-[0.6875rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            {t(`world.groups.${group}`)}
          </h2>
          <ul className="flex flex-col">
            {items.map((category) => {
              const selected = category.id === selectedId;
              return (
                <li key={category.id}>
                  <button
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-baseline gap-2 rounded-sm py-0.5 text-left text-[0.875rem] outline-none',
                      'focus-visible:ring-2 focus-visible:ring-ring',
                      selected ? 'font-medium text-primary' : 'text-foreground hover:text-primary',
                    )}
                    onClick={() => {
                      onSelect(category.id);
                    }}
                  >
                    <span className="truncate">{category.name}</span>
                    <span
                      aria-hidden="true"
                      className="min-w-3 flex-1 -translate-y-1 border-b border-dotted border-border"
                    />
                    <span className="text-[0.75rem] text-muted-foreground tabular-nums">
                      {category.entityCount}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <SetupLink projectId={projectId} className="mt-auto self-start pt-4 text-[0.75rem]" />
    </nav>
  );
}

/**
 * Mundo: o índice das categorias, as fichas da categoria escolhida e a ficha
 * aberta, lado a lado.
 */
export function WorldPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const search = useSearch({ from: '/projects/$projectId/world' });
  const navigate = useNavigate({ from: '/projects/$projectId/world' });
  const categories = useCategories(projectId);
  const index = worldIndex(categories.data ?? []);
  const fallback = index[0]?.items[0];
  const category =
    categories.data?.find(
      (candidate) =>
        candidate.id === search.category && candidate.group === 'world' && !candidate.hidden,
    ) ?? fallback;
  const entities = useEntities(projectId, category?.id);

  if (categories.isError || entities.isError) {
    return (
      <div className="p-10">
        <ErrorState
          error={categories.error ?? entities.error}
          title={t('sheets.loadError')}
          onRetry={() => {
            void categories.refetch();
            void entities.refetch();
          }}
        />
      </div>
    );
  }
  if (!categories.data) {
    return <LoadingState className="p-10" label={t('sheets.loading')} />;
  }
  if (!category) {
    return <NoCategories projectId={projectId} title={t('world.title')} />;
  }

  const select = (entity: string | undefined) => {
    void navigate({
      search: entity === undefined ? { category: category.id } : { category: category.id, entity },
    });
  };

  return (
    <div className="flex h-full">
      <CategoryIndex
        projectId={projectId}
        categories={categories.data}
        selectedId={category.id}
        onSelect={(id) => {
          void navigate({ search: { category: id } });
        }}
      />
      {entities.data ? (
        <EntityIndex
          key={category.id}
          className="w-64 shrink-0 border-r border-border"
          projectId={projectId}
          categoryId={category.id}
          title={category.name}
          entities={entities.data}
          selectedId={search.entity}
          onSelect={select}
          onCreated={(sheet) => {
            select(sheet.id);
          }}
          empty={
            <div className="flex flex-col gap-1.5">
              <p className="font-serif text-foreground">{t('world.emptyCategory')}</p>
              <p className="text-[0.8125rem] text-muted-foreground">
                {t('world.emptyHint', { category: category.name.toLowerCase() })}
              </p>
            </div>
          }
          renderItem={(entity) => (
            <>
              <span className="text-[0.875rem] leading-snug font-medium text-foreground">
                {entity.name}
              </span>
              {entity.summary ? (
                <span className="line-clamp-1 text-[0.75rem] text-muted-foreground">
                  {entity.summary}
                </span>
              ) : null}
            </>
          )}
        />
      ) : (
        <div className="w-64 shrink-0 border-r border-border">
          <LoadingState className="px-4 pt-5" label={t('sheets.loading')} />
        </div>
      )}
      <SheetPane
        projectId={projectId}
        entityId={search.entity}
        categories={categories.data}
        onSelect={(sheet) => {
          void navigate({ search: { category: sheet.categoryId, entity: sheet.id } });
        }}
        onCleared={() => {
          select(undefined);
        }}
      />
    </div>
  );
}
