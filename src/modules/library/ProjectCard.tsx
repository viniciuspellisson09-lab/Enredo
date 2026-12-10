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

/** Cartão de um projeto na Biblioteca. O cartão inteiro abre o projeto. */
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
      className="relative flex min-h-36 flex-col gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground transition-colors focus-within:border-input hover:border-input"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 pt-1 leading-snug font-medium break-words text-foreground">
          {project.available ? (
            // O `after` estende a área do link ao cartão todo, sem aninhar botões nele.
            <Link
              to="/projects/$projectId"
              params={{ projectId: project.id }}
              className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {project.name}
            </Link>
          ) : (
            project.name
          )}
        </h3>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative z-10 -mt-1 -mr-2 size-8 text-muted-foreground"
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

      {project.available ? (
        <div className="flex items-start gap-3">
          {project.cover !== null ? (
            <Cover
              projectId={project.id}
              file={project.cover}
              alt={t('covers.projectAlt', { name: project.name })}
              className="w-14"
            />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {project.description ? (
              <p className="line-clamp-3 break-words text-muted-foreground">
                {project.description}
              </p>
            ) : null}
            <ProjectProgress project={project} />
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground">{t('library.card.missingHint')}</p>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-[0.8125rem] text-muted-foreground">
        {project.available ? null : (
          <Badge variant="warning">
            <TriangleAlert aria-hidden="true" />
            {t('library.card.missingBadge')}
          </Badge>
        )}
        {project.genre ? <Badge>{project.genre}</Badge> : null}
        <span>{date}</span>
      </div>
    </li>
  );
}
