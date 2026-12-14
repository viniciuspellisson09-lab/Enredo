import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import type { Category } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { EntityIndex } from './EntityIndex';
import { useCategories, useEntities } from './queries';
import { NoCategories, SetupLink } from './SetupLink';
import { SheetPane } from './SheetPane';

/**
 * Só aparece quando o autor tem mais de uma categoria de personagens (por
 * exemplo, "Deuses" ao lado de "Personagens"): nomes em linha, a ativa com fio.
 */
function CategoryTabs({
  categories,
  selectedId,
  onSelect,
}: {
  categories: Category[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('characters.categoriesLabel')} className="border-b border-border px-4">
      <ul className="flex flex-wrap gap-x-4">
        {categories.map((category) => {
          const selected = category.id === selectedId;
          return (
            <li key={category.id}>
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                className={cn(
                  '-mb-px border-b-2 py-2 text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'border-primary font-medium text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
                onClick={() => {
                  onSelect(category.id);
                }}
              >
                {category.name}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Personagens: o elenco à esquerda, com apelidos e resumo de cada um, e a
 * ficha aberta à direita.
 */
export function CharactersPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const search = useSearch({ from: '/projects/$projectId/characters' });
  const entityId = search.entity;
  const navigate = useNavigate({ from: '/projects/$projectId/characters' });
  const categories = useCategories(projectId);
  const visible = (categories.data ?? []).filter(
    (candidate) => candidate.group === 'characters' && !candidate.hidden,
  );
  const category = visible.find((candidate) => candidate.id === search.category) ?? visible[0];
  const entities = useEntities(projectId, category?.id);
  // A categoria só vai para o endereço quando há mais de uma para escolher.
  const categorySearch =
    category && visible.length > 1 && category.id !== visible[0]?.id
      ? { category: category.id }
      : {};

  const select = (id: string | undefined) => {
    void navigate({
      search: id === undefined ? categorySearch : { ...categorySearch, entity: id },
    });
  };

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
    return <NoCategories projectId={projectId} title={t('characters.title')} />;
  }

  return (
    <div className="flex h-full">
      <h1 className="sr-only">{t('characters.title')}</h1>
      <div className="flex w-72 shrink-0 flex-col border-r border-border">
        {visible.length > 1 ? (
          <CategoryTabs
            categories={visible}
            selectedId={category.id}
            onSelect={(id) => {
              void navigate({ search: id === visible[0]?.id ? {} : { category: id } });
            }}
          />
        ) : null}
        {entities.data ? (
          <EntityIndex
            key={category.id}
            className="min-h-0 flex-1"
            projectId={projectId}
            categoryId={category.id}
            title={visible.length > 1 ? category.name : t('characters.listLabel')}
            entities={entities.data}
            selectedId={entityId}
            onSelect={select}
            onCreated={(sheet) => {
              select(sheet.id);
            }}
            empty={
              <div className="flex flex-col gap-1.5">
                <p className="font-serif text-foreground">{t('characters.empty')}</p>
                <p className="text-[0.8125rem] text-muted-foreground">
                  {t('characters.emptyHint')}
                </p>
              </div>
            }
            renderItem={(entity) => (
              <>
                <span className="font-serif text-[0.9375rem] leading-snug text-foreground">
                  {entity.name}
                </span>
                {entity.aliases.length > 0 ? (
                  <span className="text-[0.75rem] text-muted-foreground italic">
                    {entity.aliases.join(', ')}
                  </span>
                ) : null}
                {entity.summary ? (
                  <span className="line-clamp-2 text-[0.75rem] leading-snug text-muted-foreground">
                    {entity.summary}
                  </span>
                ) : null}
              </>
            )}
          />
        ) : (
          <LoadingState className="px-4 pt-5" label={t('sheets.loading')} />
        )}
        <SetupLink projectId={projectId} className="mx-4 mt-2 mb-4 self-start text-[0.75rem]" />
      </div>
      <SheetPane
        projectId={projectId}
        entityId={entityId}
        categories={categories.data}
        onSelect={(sheet) => {
          void navigate({
            search:
              sheet.categoryId === visible[0]?.id || !visible.some((c) => c.id === sheet.categoryId)
                ? { entity: sheet.id }
                : { category: sheet.categoryId, entity: sheet.id },
          });
        }}
        onCleared={() => {
          select(undefined);
        }}
      />
    </div>
  );
}
