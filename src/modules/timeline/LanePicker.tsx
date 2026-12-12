import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { LaneKind } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/field';

import { MAX_LANES } from './ruler';

export interface LaneCandidate {
  id: string;
  name: string;
}

function PickerBody({
  kind,
  candidates,
  chosen,
  onApply,
}: {
  kind: LaneKind;
  candidates: LaneCandidate[];
  chosen: string[];
  onApply: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState(chosen);
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLocaleLowerCase('pt-BR');
  const shown = candidates.filter(
    (candidate) => needle === '' || candidate.name.toLocaleLowerCase('pt-BR').includes(needle),
  );
  const full = picked.length >= MAX_LANES;
  const toggle = (id: string) => {
    setPicked((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );
  };
  return (
    <div className="flex flex-col gap-4">
      {candidates.length === 0 ? (
        <p className="text-[0.875rem] text-muted-foreground">
          {t(`timeline.ruler.noCandidates.${kind}`)}
        </p>
      ) : (
        <>
          {candidates.length > 10 ? (
            <Input
              aria-label={t('timeline.ruler.filterLanes')}
              placeholder={t('timeline.ruler.filterLanes')}
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
              }}
            />
          ) : null}
          <ul
            aria-label={t(`timeline.ruler.candidates.${kind}`)}
            className="-mx-1 flex max-h-[45vh] flex-col overflow-y-auto"
          >
            {shown.map((candidate) => {
              const checked = picked.includes(candidate.id);
              return (
                <li key={candidate.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-sm px-1 py-1.5 text-[0.875rem] hover:bg-muted/60">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      checked={checked}
                      disabled={!checked && full}
                      onChange={() => {
                        toggle(candidate.id);
                      }}
                    />
                    <span className="min-w-0 break-words">{candidate.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="text-[0.75rem] text-muted-foreground tabular-nums">
            {t('timeline.ruler.picked', { count: picked.length, max: MAX_LANES })}
          </p>
        </>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button
          onClick={() => {
            onApply(picked);
          }}
        >
          {t('timeline.ruler.applyLanes')}
        </Button>
      </DialogFooter>
    </div>
  );
}

/**
 * Escolha das faixas da régua: personagens, lugares ou linhas de enredo, na
 * ordem em que forem marcados.
 */
export function LanePicker({
  open,
  kind,
  candidates,
  chosen,
  onApply,
  onClose,
}: {
  open: boolean;
  kind: LaneKind;
  candidates: LaneCandidate[];
  chosen: string[];
  onApply: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {open ? (
        <DialogContent
          title={t(`timeline.ruler.pickTitle.${kind}`)}
          description={t('timeline.ruler.pickDescription')}
        >
          <PickerBody kind={kind} candidates={candidates} chosen={chosen} onApply={onApply} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
