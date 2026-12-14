import { Link, useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Copy,
  EllipsisVertical,
  ListX,
  Pencil,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ProjectSummary } from '@/shared/api';
import { formatDate, formatNumber } from '@/shared/lib/format';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Cover } from '@/shared/ui/cover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { GoalProgress } from '@/shared/ui/goal-progress';

export interface ProjectCardActions {
  onEdit: (project: ProjectSummary) => void;
  onDuplicate: (project: ProjectSummary) => void;
  onSetArchived: (project: ProjectSummary, archived: boolean) => void;
  onForget: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
}

/**
 * Palavras escritas e, se os livros têm metas, a barra da soma delas. Os
 * números são os do último fechamento do projeto.
 */
function ProjectProgress({ project }: { project: ProjectSummary }) {
  const { t } = useTranslation();
  if (project.wordGoal !== null) {
    return (
      <GoalProgress
        done={project.wordCount}
        goal={project.wordGoal}
        label={t('library.card.goalLabel')}
        text={t('library.card.goal', {
          done: formatNumber(project.wordCount),
          goal: formatNumber(project.wordGoal),
        })}
      />
    );
  }
  if (project.wordCount === 0) return null;
  return (
    <p className="text-[0.8125rem] text-muted-foreground">
      {t('library.card.words', {
        count: project.wordCount,
        formatted: formatNumber(project.wordCount),
      })}
    </p>
  );
}

/**
 * Um projeto no catálogo da Biblioteca: uma linha com título, gênero, data,
 * sinopse e progresso. A linha inteira abre o projeto.
 */
export function ProjectCard({
  project,
  actions,
}: {
  project: ProjectSummary;
  actions: ProjectCardActions;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const archived = project.archivedAt !== null;
  const date = project.lastOpenedAt
    ? t('library.card.lastOpened', { date: formatDate(project.lastOpenedAt) })
    : t('library.card.created', { date: formatDate(project.createdAt) });

  return (
    <li
      data-project-id={project.id}
      className="relative grid grid-cols-[1fr_auto] gap-x-6 border-b border-border py-5 transition-colors focus-within:bg-accent/40 hover:bg-accent/40"
    >
      <div className="flex min-w-0 gap-5 px-1">
        {project.available && project.cover !== null ? (
          <Cover
            projectId={project.id}
            file={project.cover}
            alt={t('covers.projectAlt', { name: project.name })}
            className="w-12 shrink-0"
          />
        ) : null}
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className="font-serif text-[1.25rem] leading-snug font-semibold break-words text-foreground">
            {project.available ? (
              // O `after` estende a área do link à linha toda, sem aninhar botões nele.
              <Link
                to="/projects/$projectId"
                params={{ projectId: project.id }}
                className="rounded-sm outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"
              >
                {project.name}
              </Link>
            ) : (
              project.name
            )}
          </h3>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
            {project.available ? null : (
              <Badge variant="warning">
                <TriangleAlert aria-hidden="true" />
                {t('library.card.missingBadge')}
              </Badge>
            )}
            {project.genre ? (
              <>
                <span className="font-serif text-[0.875rem] text-foreground/80 italic">
                  {project.genre}
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            <span>{date}</span>
          </p>
          {project.available ? (
            <>
              {project.description ? (
                <p className="line-clamp-2 max-w-[62ch] break-words text-muted-foreground">
                  {project.description}
                </p>
              ) : null}
              <div className="max-w-xs pt-1 empty:hidden">
                <ProjectProgress project={project} />
              </div>
            </>
          ) : (
            <p className="max-w-[62ch] text-muted-foreground">{t('library.card.missingHint')}</p>
          )}
        </div>
      </div>
      <div className="pr-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative z-10 size-8 text-muted-foreground"
              aria-label={t('library.card.actions', { name: project.name })}
            >
              <EllipsisVertical aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {project.available ? (
              <>
                <DropdownMenuItem
                  onSelect={() => {
                    void navigate({
                      to: '/projects/$projectId',
                      params: { projectId: project.id },
                    });
                  }}
                >
                  <BookOpen aria-hidden="true" />
                  {t('library.card.open')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    actions.onEdit(project);
                  }}
                >
                  <Pencil aria-hidden="true" />
                  {t('library.card.edit')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    actions.onDuplicate(project);
                  }}
                >
                  <Copy aria-hidden="true" />
                  {t('library.card.duplicate')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => {
                    actions.onSetArchived(project, !archived);
                  }}
                >
                  {archived ? (
                    <ArchiveRestore aria-hidden="true" />
                  ) : (
                    <Archive aria-hidden="true" />
                  )}
                  {archived ? t('library.card.unarchive') : t('library.card.archive')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    actions.onDelete(project);
                  }}
                >
                  <Trash2 aria-hidden="true" />
                  {t('library.delete.action')}
                </DropdownMenuItem>
              </>
            ) : (
              <DropdownMenuItem
                onSelect={() => {
                  actions.onForget(project);
                }}
              >
                <ListX aria-hidden="true" />
                {t('library.card.forget')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
