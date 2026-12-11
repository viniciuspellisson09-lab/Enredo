import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { ErrorState, LoadingState } from '@/shared/ui/states';

import { EntityIndex } from './EntityIndex';
import { useCategories, useEntities } from './queries';
import { SheetPane } from './SheetPane';

/**
 * Personagens: o elenco à esquerda, com apelidos e resumo de cada um, e a
 * ficha aberta à direita.
 */
export function CharactersPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const { entity: entityId } = useSearch({ from: '/projects/$projectId/characters' });
  const navigate = useNavigate({ from: '/projects/$projectId/characters' });
  const categories = useCategories(projectId);
  const category = categories.data?.find(
    (candidate) => candidate.group === 'characters' && !candidate.hidden,
  );
  const entities = useEntities(projectId, category?.id);

  const select = (id: string | undefined) => {
    void navigate({ search: id === undefined ? {} : { entity: id } });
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
  if (!categories.data || !category || !entities.data) {
    return <LoadingState className="p-10" label={t('sheets.loading')} />;
  }

  return (
    <div className="flex h-full">
      <h1 className="sr-only">{t('characters.title')}</h1>
      <EntityIndex
        className="w-72 shrink-0 border-r border-border"
        projectId={projectId}
        categoryId={category.id}
        title={t('characters.listLabel')}
        entities={entities.data}
        selectedId={entityId}
        onSelect={select}
        onCreated={(sheet) => {
          select(sheet.id);
        }}
        empty={
          <div className="flex flex-col gap-1.5">
            <p className="font-serif text-foreground">{t('characters.empty')}</p>
            <p className="text-[0.8125rem] text-muted-foreground">{t('characters.emptyHint')}</p>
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
      <SheetPane
        projectId={projectId}
        entityId={entityId}
        categories={categories.data}
        onSelect={(sheet) => {
          select(sheet.id);
        }}
        onCleared={() => {
          select(undefined);
        }}
      />
    </div>
  );
}
