import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Users, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { CardLinks, PlanningSection } from '@/modules/plot';
import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import { EntityLink } from '@/modules/timeline/EventSection';
import { commands, queryKeys, type NodeKind, type SceneCast } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { useSceneCast } from './cast-query';

/** Cabeça de bloco do painel: versaletes sobre fio, como na margem das notas. */
function PanelHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
    >
      {children}
    </h3>
  );
}

/**
 * Quem e o que participa deste texto: as fichas ligadas e as sugestões
 * tiradas do texto salvo. Nada é ligado sem o autor pedir.
 */
export function ScenePanel({
  projectId,
  nodeId,
  nodeKind,
  onClose,
}: {
  projectId: string;
  nodeId: string;
  nodeKind: NodeKind;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const cast = useSceneCast(projectId, nodeId);
  const categories = useCategories(projectId).data ?? [];
  const entities = useAllEntities(projectId).data ?? [];
  const [picked, setPicked] = useState('');
  const change = useMutation({
    mutationFn: ({ entityId, link }: { entityId: string; link: boolean }) =>
      link
        ? commands.sceneLink(projectId, nodeId, entityId)
        : commands.sceneUnlink(projectId, nodeId, entityId),
    onSuccess: (result: SceneCast, { entityId }) => {
      queryClient.setQueryData(queryKeys.sceneCast(projectId, nodeId), result);
      // A ficha passa (ou deixa) de listar este texto em "Aparece em".
      void queryClient.invalidateQueries({ queryKey: queryKeys.appearances(projectId, entityId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sheets(projectId) });
    },
  });
  const where = nodeKind === 'chapter' ? 'chapter' : 'scene';
  const groupOf = (categoryId: string) =>
    categories.find((category) => category.id === categoryId)?.name ?? '';

  const linkedIds = new Set(cast.data?.linked.map((entity) => entity.id));
  const pickGroups = categories
    .map((category) => ({
      category,
      items: entities.filter(
        (entity) => entity.categoryId === category.id && !linkedIds.has(entity.id),
      ),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <aside
      aria-labelledby="cena-titulo"
      className="flex w-72 shrink-0 flex-col border-l border-border bg-muted/30"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <h2
          id="cena-titulo"
          className="flex items-center gap-2 text-[0.875rem] font-semibold text-foreground"
        >
          <Users aria-hidden="true" className="size-4 text-muted-foreground" />
          {t(`writing.cast.title.${where}`)}
        </h2>
        <button
          type="button"
          aria-label={t('writing.cast.close')}
          onClick={onClose}
          className="rounded-sm p-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <p className="px-4 pt-1 pb-3 text-[0.8125rem] text-muted-foreground">
        {t(`writing.cast.description.${where}`)}
      </p>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto border-t border-border px-4 py-4">
        {nodeKind === 'scene' ? <PlanningSection projectId={projectId} nodeId={nodeId} /> : null}
        {cast.data ? (
          <>
            {nodeKind === 'scene' && cast.data.cards.length > 0 ? (
              <section
                aria-labelledby="cena-cartoes"
                className="flex flex-col gap-2 text-[0.8125rem]"
              >
                <PanelHeading id="cena-cartoes">{t('writing.cast.cards')}</PanelHeading>
                <CardLinks
                  projectId={projectId}
                  cards={cast.data.cards}
                  label={t('writing.cast.cards')}
                />
              </section>
            ) : null}
            <section aria-labelledby="cena-ligadas" className="flex flex-col gap-2">
              <PanelHeading id="cena-ligadas">{t('writing.cast.linked')}</PanelHeading>
              {cast.data.linked.length === 0 ? (
                <p className="text-[0.8125rem] text-muted-foreground">
                  {t(`writing.cast.empty.${where}`)}
                </p>
              ) : (
                <ul aria-label={t('writing.cast.linked')} className="flex flex-col">
                  {cast.data.linked.map((entity) => (
                    <li
                      key={entity.id}
                      className="flex items-baseline gap-2 border-b border-border/70 py-1"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <EntityLink entity={entity} categories={categories} />
                        <span className="text-[0.75rem] text-muted-foreground">
                          {groupOf(entity.categoryId)}
                        </span>
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 self-center text-muted-foreground hover:text-foreground"
                        aria-label={t('writing.cast.unlink', { name: entity.name })}
                        disabled={change.isPending}
                        onClick={() => {
                          change.mutate({ entityId: entity.id, link: false });
                        }}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {pickGroups.length > 0 ? (
                <form
                  className="flex items-center gap-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!picked) return;
                    change.mutate(
                      { entityId: picked, link: true },
                      {
                        onSuccess: () => {
                          setPicked('');
                        },
                      },
                    );
                  }}
                >
                  <select
                    aria-label={t('writing.cast.pick')}
                    className={cn(quietSelect, 'mx-0 min-w-0 flex-1 text-[0.8125rem]')}
                    value={picked}
                    onChange={(event) => {
                      setPicked(event.target.value);
                    }}
                  >
                    <option value="">{t('writing.cast.pick')}</option>
                    {pickGroups.map(({ category, items }) => (
                      <optgroup key={category.id} label={category.name}>
                        {items.map((entity) => (
                          <option key={entity.id} value={entity.id}>
                            {entity.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <Button
                    type="submit"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={t('writing.cast.add')}
                    disabled={!picked || change.isPending}
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </form>
              ) : null}
            </section>

            <section aria-labelledby="cena-sugestoes" className="flex flex-col gap-2">
              <PanelHeading id="cena-sugestoes">{t('writing.cast.suggested')}</PanelHeading>
              {cast.data.suggested.length === 0 ? (
                <p className="text-[0.8125rem] text-muted-foreground">
                  {t('writing.cast.noSuggestions')}
                </p>
              ) : (
                <>
                  <p className="text-[0.8125rem] text-muted-foreground">
                    {t('writing.cast.suggestedHint')}
                  </p>
                  <ul aria-label={t('writing.cast.suggested')} className="flex flex-col">
                    {cast.data.suggested.map((entity) => (
                      <li
                        key={entity.id}
                        className="flex items-baseline gap-2 border-b border-border/70 py-1"
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-serif text-foreground">{entity.name}</span>
                          <span className="text-[0.75rem] text-muted-foreground">
                            {groupOf(entity.categoryId)}
                          </span>
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 shrink-0 self-center px-2 text-[0.75rem]"
                          aria-label={t('writing.cast.linkSuggested', { name: entity.name })}
                          disabled={change.isPending}
                          onClick={() => {
                            change.mutate({ entityId: entity.id, link: true });
                          }}
                        >
                          {t('writing.cast.link')}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </>
        ) : cast.isError ? (
          <ErrorState
            error={cast.error}
            title={t('writing.cast.loadError')}
            onRetry={() => {
              void cast.refetch();
            }}
          />
        ) : (
          <LoadingState label={t('writing.cast.loading')} />
        )}
        {change.isError ? (
          <p role="alert" className="text-[0.8125rem] text-destructive">
            {t('writing.cast.changeError')}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
