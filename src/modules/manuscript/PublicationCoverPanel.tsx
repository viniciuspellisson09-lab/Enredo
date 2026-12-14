import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAssets } from '@/modules/files/queries';
import { original } from '@/modules/manuscript/publication-cover';
import { type CoverPanel, type CoverSpec } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Field, Input, Select, Textarea } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

interface Props {
  projectId: string;
  cover: CoverSpec;
  busy: boolean;
  spread: boolean;
  digital?: boolean;
  pages: number;
  onChange: (next: CoverSpec) => void;
}

export function PublicationCoverPanel({
  projectId,
  cover,
  busy,
  spread,
  digital,
  pages,
  onChange,
}: Props) {
  const { t } = useTranslation();
  const { data, error } = useAssets(projectId);
  const images =
    data?.filter(
      (a) => a.group === 'image' && ['image/png', 'image/jpeg', 'image/webp'].includes(a.mime),
    ) ?? [];
  const [side, setSide] = useState<'front' | 'back'>('front');
  const face = spread ? side : 'front';
  const panel = cover[face] ?? cover.front;
  const crop = panel.crop;
  const measures = cover.measures;
  const patch = (changes: Partial<CoverPanel>) => {
    onChange({ ...cover, [face]: { ...panel, ...changes } });
  };
  const valid =
    measures !== null &&
    measures.spine >= 0.1 &&
    measures.spine <= 100 &&
    measures.bleed >= 0 &&
    measures.bleed <= 25;
  return (
    <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 text-sm">
      <p className="text-muted-foreground">
        {digital
          ? t('publication.epub.frontHint')
          : t('publication.pdf.trim', { width: cover.width, height: cover.height })}
      </p>
      {spread ? (
        <div className="flex flex-col gap-2.5 border-b border-border pb-3">
          <p>{t('publication.pdf.spec')}</p>
          <div className="grid grid-cols-2 gap-2">
            {(['bleed', 'spine'] as const).map((key) => (
              <Field key={key} label={t(`publication.pdf.${key}`)}>
                {(control) => (
                  <Input
                    {...control}
                    type="number"
                    min={key === 'bleed' ? 0 : 0.1}
                    max={key === 'bleed' ? 25 : 100}
                    step="0.1"
                    value={measures && measures[key] >= 0 ? measures[key] : ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      onChange({
                        ...cover,
                        measures: {
                          bleed: measures?.bleed ?? -1,
                          spine: measures?.spine ?? -1,
                          confirmedPages: 0,
                          [key]: value === '' ? -1 : Number(value),
                        },
                      });
                    }}
                  />
                )}
              </Field>
            ))}
          </div>
          {valid ? (
            <p className="text-xs text-muted-foreground">
              {t('publication.pdf.total', {
                width: +(cover.width * 2 + measures.spine + 2 * measures.bleed).toFixed(2),
                height: +(cover.height + 2 * measures.bleed).toFixed(2),
              })}
            </p>
          ) : null}
          {pages > 0 && valid ? (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 accent-primary"
                checked={measures.confirmedPages === pages}
                onChange={(e) => {
                  onChange({
                    ...cover,
                    measures: { ...measures, confirmedPages: e.target.checked ? pages : 0 },
                  });
                }}
              />
              {t('publication.pdf.confirm', { pages })}
            </label>
          ) : (
            <p className="text-xs text-muted-foreground">{t('publication.pdf.check')}</p>
          )}
          <div className="grid grid-cols-2 gap-1">
            {(['back', 'front'] as const).map((key) => (
              <Button
                key={key}
                size="sm"
                aria-pressed={face === key}
                variant={face === key ? 'secondary' : 'outline'}
                onClick={() => {
                  setSide(key);
                }}
              >
                {t(key === 'front' ? 'publication.pdf.frontSide' : 'publication.pdf.back')}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      {error ? <ErrorState error={error} /> : null}
      <Field label={t('publication.pdf.image')} hint={t('publication.pdf.imageHint')}>
        {(control) => (
          <Select
            {...control}
            value={crop?.assetId ?? ''}
            onChange={(event) => {
              patch({ crop: event.target.value ? original(event.target.value) : null });
            }}
          >
            <option value="">{t('publication.pdf.noImage')}</option>
            {crop && !images.some((img) => img.id === crop.assetId) ? (
              <option disabled value={crop.assetId}>
                {t('publication.pdf.unavailable')}
              </option>
            ) : null}
            {images.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.width} × {a.height}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {crop ? (
        <div className="grid grid-cols-2 gap-3">
          {(['zoom', 'x', 'y', 'dim'] as const).map((key) => (
            <label className="flex flex-col gap-1 text-[0.8125rem]" key={key}>
              {t(`publication.pdf.${key}`)} ·{' '}
              {key === 'zoom' ? Math.round(crop.zoom * 100) : crop[key]}%
              <input
                type="range"
                min={key === 'zoom' ? 1 : 0}
                max={key === 'zoom' ? 5 : 100}
                step={key === 'zoom' ? 0.05 : 1}
                className="min-w-0 accent-primary"
                value={crop[key]}
                onChange={(event) => {
                  patch({ crop: { ...crop, [key]: Number(event.target.value) } });
                }}
              />
            </label>
          ))}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {(['background', 'ink'] as const).map((key) => (
          <Field key={key} label={t(`publication.pdf.${key}`)}>
            {(control) => (
              <Input
                type="color"
                {...control}
                className="cursor-pointer px-1"
                value={panel[key]}
                onChange={(event) => {
                  patch({ [key]: event.target.value });
                }}
              />
            )}
          </Field>
        ))}
      </div>
      {panel.labels.map((label, index) => {
        const name = face === 'back' ? 'backText' : index ? 'author' : 'title';
        const update = (next: Partial<typeof label>) => {
          patch({ labels: panel.labels.map((l, i) => (i === index ? { ...l, ...next } : l)) });
        };
        return (
          <fieldset key={name} className="flex min-w-0 flex-col gap-2 border-t border-border pt-2">
            <Field label={t(`publication.pdf.${name}`)}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={face === 'back' ? 5 : 2}
                  maxLength={face === 'back' ? 3000 : 250}
                  className="min-h-12 py-2"
                  value={label.text}
                  onChange={(e) => {
                    update({ text: e.target.value });
                  }}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('publication.pdf.points')}>
                {(control) => (
                  <Input
                    {...control}
                    type="number"
                    min={6}
                    max={96}
                    value={label.points || ''}
                    onChange={(e) => {
                      update({ points: Number(e.target.value) });
                    }}
                  />
                )}
              </Field>
              <label className="flex flex-col justify-between gap-2">
                {t('publication.pdf.top')} {label.top}%
                <input
                  className="mb-2 min-w-0 accent-primary"
                  type="range"
                  min="0"
                  max="95"
                  value={label.top}
                  onChange={(e) => {
                    update({ top: Number(e.target.value) });
                  }}
                />
              </label>
            </div>
            <div className="flex gap-3">
              {(['centered', 'bold'] as const).map((k) => (
                <label key={k} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="accent-primary"
                    checked={label[k]}
                    onChange={(e) => {
                      update({ [k]: e.target.checked });
                    }}
                  />
                  {t(`publication.pdf.${k}`)}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </fieldset>
  );
}
