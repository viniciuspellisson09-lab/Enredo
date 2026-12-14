import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useBooks, useOutline } from '@/modules/manuscript';
import { useCategories, useEntities } from '@/modules/sheets/queries';
import type { ArcMark, ArcMarkKind, ArcPoint } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Select } from '@/shared/ui/field';
import { RadioCard, RadioCards } from '@/shared/ui/radio-cards';
import { ErrorState } from '@/shared/ui/states';

import { useBoard, useBoards } from './queries';
import { lanesOf } from './storyboard';

const KINDS: ArcMarkKind[] = ['scene', 'card', 'event'];

function Hint({ children }: { children: string }) {
  return <p className="text-[0.8125rem] text-muted-foreground">{children}</p>;
}

function ScenePicker({
  projectId,
  bookId,
  value,
  onChange,
}: {
  projectId: string;
  bookId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const outline = useOutline(projectId, bookId);
  const lanes = lanesOf(outline.data?.nodes ?? []).filter((lane) => lane.scenes.length > 0);
  if (outline.data && lanes.length === 0) return <Hint>{t('plot.arcs.markDialog.noScenes')}</Hint>;
  return (
    <Field label={t('plot.arcs.markDialog.scene')}>
      {(control) => (
        <Select
          {...control}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        >
          <option value="">{t('plot.arcs.markDialog.pick')}</option>
          {lanes.map((lane) => (
            <optgroup key={lane.chapter.id} label={lane.chapter.title}>
              {lane.scenes.map((scene) => (
                <option key={scene.id} value={scene.id}>
                  {scene.title}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      )}
    </Field>
  );
}

function CardPicker({
  projectId,
  boardId,
  value,
  onChange,
}: {
  projectId: string;
  boardId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const board = useBoard(projectId, boardId);
  const cards = board.data?.cards ?? [];
  if (board.data && cards.length === 0) return <Hint>{t('plot.arcs.markDialog.noCards')}</Hint>;
  return (
    <Field label={t('plot.arcs.markDialog.card')}>
      {(control) => (
        <Select
          {...control}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        >
          <option value="">{t('plot.arcs.markDialog.pick')}</option>
          {cards.map((card) => (
            <option key={card.id} value={card.id}>
              {card.title}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function EventPicker({
  projectId,
  value,
  onChange,
}: {
  projectId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const categories = useCategories(projectId);
  const category = categories.data?.find((candidate) => candidate.builtInKey === 'event');
  const events = useEntities(projectId, category?.id);
  const list = events.data ?? [];
  if ((categories.data && !category) || (events.data && list.length === 0)) {
    return <Hint>{t('plot.arcs.markDialog.noEvents')}</Hint>;
  }
  return (
    <Field label={t('plot.arcs.markDialog.event')}>
      {(control) => (
        <Select
          {...control}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        >
          <option value="">{t('plot.arcs.markDialog.pick')}</option>
          {list.map((entity) => (
            <option key={entity.id} value={entity.id}>
              {entity.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function MarkForm({
  projectId,
  point,
  pending,
  error,
  onSave,
}: {
  projectId: string;
  point: ArcPoint;
  pending: boolean;
  error: unknown;
  onSave: (mark: ArcMark) => void;
}) {
  const { t } = useTranslation();
  const books = useBooks(projectId).data ?? [];
  const boards = useBoards(projectId).data ?? [];
  const [kind, setKind] = useState<ArcMarkKind>(
    point.card ? 'card' : point.event ? 'event' : 'scene',
  );
  const [picked, setPicked] = useState<Record<ArcMarkKind, string>>({
    scene: point.scene?.id ?? '',
    card: point.card?.id ?? '',
    event: point.event?.id ?? '',
  });
  const [bookId, setBookId] = useState(point.scene?.bookId ?? '');
  const [boardId, setBoardId] = useState(point.card?.boardId ?? '');
  const book = bookId !== '' ? bookId : (books[0]?.id ?? '');
  const board = boardId !== '' ? boardId : (boards[0]?.id ?? '');
  const pick = (id: string) => {
    setPicked({ ...picked, [kind]: id });
  };
  const chosen = picked[kind];

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen !== '' && !pending) onSave({ kind, id: chosen });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1.5 text-sm font-medium text-foreground">
          {t('plot.arcs.markDialog.kind')}
        </legend>
        <RadioCards
          className="grid-cols-3 gap-2 sm:grid-cols-3"
          value={kind}
          onValueChange={(value) => {
            setKind(value as ArcMarkKind);
          }}
        >
          {KINDS.map((option) => (
            <RadioCard
              key={option}
              value={option}
              className="p-3"
              label={t(`plot.arcs.markKinds.${option}`)}
            />
          ))}
        </RadioCards>
      </fieldset>

      {kind === 'scene' ? (
        <>
          {books.length > 1 ? (
            <Field label={t('plot.arcs.markDialog.book')}>
              {(control) => (
                <Select
                  {...control}
                  value={book}
                  onChange={(event) => {
                    setBookId(event.target.value);
                    pick('');
                  }}
                >
                  {books.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.title}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          {book !== '' ? (
            <ScenePicker projectId={projectId} bookId={book} value={chosen} onChange={pick} />
          ) : (
            <Hint>{t('plot.arcs.markDialog.noScenes')}</Hint>
          )}
        </>
      ) : null}

      {kind === 'card' ? (
        boards.length === 0 ? (
          <Hint>{t('plot.arcs.markDialog.noBoards')}</Hint>
        ) : (
          <>
            <Field label={t('plot.arcs.markDialog.board')}>
              {(control) => (
                <Select
                  {...control}
                  value={board}
                  onChange={(event) => {
                    setBoardId(event.target.value);
                    pick('');
                  }}
                >
                  {boards.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <CardPicker projectId={projectId} boardId={board} value={chosen} onChange={pick} />
          </>
        )
      ) : null}

      {kind === 'event' ? (
        <EventPicker projectId={projectId} value={chosen} onChange={pick} />
      ) : null}

      {error ? <ErrorState error={error} title={t('plot.arcs.saveError')} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('plot.arcs.markDialog.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending || chosen === ''}>
          {t('plot.arcs.markDialog.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Escolhe onde o ponto acontece: uma cena, um cartão ou um acontecimento. */
export function MarkDialog({
  projectId,
  point,
  number,
  pending,
  error,
  onSave,
  onClose,
}: {
  projectId: string;
  point: ArcPoint | null;
  number: number;
  pending: boolean;
  error: unknown;
  onSave: (mark: ArcMark) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={point !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {point ? (
        <DialogContent
          title={t('plot.arcs.markDialog.title', { number })}
          description={t('plot.arcs.markDialog.description')}
        >
          <MarkForm
            key={point.id}
            projectId={projectId}
            point={point}
            pending={pending}
            error={error}
            onSave={onSave}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
