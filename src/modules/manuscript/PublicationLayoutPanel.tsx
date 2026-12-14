import { useTranslation } from 'react-i18next';

import type {
  ChapterBreak,
  ChapterStyle,
  PageNumberStart,
  PageSizePreset,
  PublicationFont,
  PublicationLayout,
  RunningFooter,
  RunningHeader,
  TextAlignment,
} from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Field, Input, Select } from '@/shared/ui/field';

interface Props {
  layout: PublicationLayout;
  busy: boolean;
  revision?: boolean;
  onChange: (next: PublicationLayout) => void;
  onResetPreset: () => void;
}

function clampInt(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function clampFloat(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseFloat(value);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function PublicationLayoutPanel({ layout, busy, revision, onChange, onResetPreset }: Props) {
  const { t } = useTranslation();

  function patch(partial: Partial<PublicationLayout>) {
    onChange({ ...layout, ...partial });
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2.5 border-b border-border pb-3">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('publication.layout.pageSection')}
        </h3>
        <Field label={t('publication.layout.pageSize')}>
          {(control) => (
            <Select
              {...control}
              value={layout.pageSize}
              disabled={busy}
              onChange={(e) => {
                patch({ pageSize: e.target.value as PageSizePreset });
              }}
            >
              <option value="a5">{t('publication.layout.pageSizes.a5')}</option>
              <option value="trade14x21">{t('publication.layout.pageSizes.trade14x21')}</option>
              <option value="trade16x23">{t('publication.layout.pageSizes.trade16x23')}</option>
              <option value="a4">{t('publication.layout.pageSizes.a4')}</option>
              <option value="custom">{t('publication.layout.pageSizes.custom')}</option>
            </Select>
          )}
        </Field>
        {layout.pageSize === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('publication.layout.customWidth')}>
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  min={90}
                  max={350}
                  value={layout.customWidthMm}
                  disabled={busy}
                  onChange={(e) => {
                    patch({
                      customWidthMm: clampInt(e.target.value, layout.customWidthMm, 90, 350),
                    });
                  }}
                />
              )}
            </Field>
            <Field label={t('publication.layout.customHeight')}>
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  min={120}
                  max={450}
                  value={layout.customHeightMm}
                  disabled={busy}
                  onChange={(e) => {
                    patch({
                      customHeightMm: clampInt(e.target.value, layout.customHeightMm, 120, 450),
                    });
                  }}
                />
              )}
            </Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('publication.layout.marginInner')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={8}
                max={60}
                value={layout.margins.innerMm}
                disabled={busy}
                onChange={(e) => {
                  patch({
                    margins: {
                      ...layout.margins,
                      innerMm: clampInt(e.target.value, layout.margins.innerMm, 8, 60),
                    },
                  });
                }}
              />
            )}
          </Field>
          <Field label={t('publication.layout.marginOuter')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={8}
                max={60}
                value={layout.margins.outerMm}
                disabled={busy}
                onChange={(e) => {
                  patch({
                    margins: {
                      ...layout.margins,
                      outerMm: clampInt(e.target.value, layout.margins.outerMm, 8, 60),
                    },
                  });
                }}
              />
            )}
          </Field>
          <Field label={t('publication.layout.marginTop')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={8}
                max={60}
                value={layout.margins.topMm}
                disabled={busy}
                onChange={(e) => {
                  patch({
                    margins: {
                      ...layout.margins,
                      topMm: clampInt(e.target.value, layout.margins.topMm, 8, 60),
                    },
                  });
                }}
              />
            )}
          </Field>
          <Field label={t('publication.layout.marginBottom')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={8}
                max={60}
                value={layout.margins.bottomMm}
                disabled={busy}
                onChange={(e) => {
                  patch({
                    margins: {
                      ...layout.margins,
                      bottomMm: clampInt(e.target.value, layout.margins.bottomMm, 8, 60),
                    },
                  });
                }}
              />
            )}
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">{t('publication.layout.marginsHint')}</p>
      </section>

      <section className="space-y-2.5 border-b border-border pb-3">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('publication.layout.typographySection')}
        </h3>
        <Field label={t('publication.layout.fontFamily')}>
          {(control) => (
            <Select
              {...control}
              value={layout.fontFamily}
              disabled={busy}
              onChange={(e) => {
                patch({ fontFamily: e.target.value as PublicationFont });
              }}
            >
              <option value="literata">{t('publication.layout.fonts.literata')}</option>
              <option value="ibmPlexSans">{t('publication.layout.fonts.ibmPlexSans')}</option>
              <option value="mono">{t('publication.layout.fonts.mono')}</option>
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('publication.layout.fontSize')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={8}
                max={18}
                step={0.5}
                value={layout.fontSizePt}
                disabled={busy}
                onChange={(e) => {
                  patch({ fontSizePt: clampFloat(e.target.value, layout.fontSizePt, 8, 18) });
                }}
              />
            )}
          </Field>
          <Field label={t('publication.layout.lineHeight')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={1.1}
                max={2.4}
                step={0.05}
                value={layout.lineHeight}
                disabled={busy}
                onChange={(e) => {
                  patch({ lineHeight: clampFloat(e.target.value, layout.lineHeight, 1.1, 2.4) });
                }}
              />
            )}
          </Field>
          <Field label={t('publication.layout.firstLineIndent')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={0}
                max={25}
                value={layout.firstLineIndentMm}
                disabled={busy}
                onChange={(e) => {
                  patch({
                    firstLineIndentMm: clampInt(e.target.value, layout.firstLineIndentMm, 0, 25),
                  });
                }}
              />
            )}
          </Field>
          <Field label={t('publication.layout.paragraphSpacing')}>
            {(control) => (
              <Input
                {...control}
                type="number"
                min={0}
                max={24}
                value={layout.paragraphSpacingPt}
                disabled={busy}
                onChange={(e) => {
                  patch({
                    paragraphSpacingPt: clampInt(e.target.value, layout.paragraphSpacingPt, 0, 24),
                  });
                }}
              />
            )}
          </Field>
        </div>
        <Field label={t('publication.layout.alignment')}>
          {(control) => (
            <Select
              {...control}
              value={layout.alignment}
              disabled={busy}
              onChange={(e) => {
                patch({ alignment: e.target.value as TextAlignment });
              }}
            >
              <option value="justify">{t('publication.layout.alignments.justify')}</option>
              <option value="left">{t('publication.layout.alignments.left')}</option>
            </Select>
          )}
        </Field>
      </section>

      <section className="space-y-2.5 border-b border-border pb-3">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('publication.layout.chaptersSection')}
        </h3>
        <Field label={t('publication.layout.chapterStyle')}>
          {(control) => (
            <Select
              {...control}
              value={layout.chapterStyle}
              disabled={busy}
              onChange={(e) => {
                patch({ chapterStyle: e.target.value as ChapterStyle });
              }}
            >
              <option value="classic">{t('publication.layout.chapterStyles.classic')}</option>
              <option value="leftAligned">
                {t('publication.layout.chapterStyles.leftAligned')}
              </option>
              <option value="minimal">{t('publication.layout.chapterStyles.minimal')}</option>
            </Select>
          )}
        </Field>
        <Field label={t('publication.layout.chapterBreak')}>
          {(control) => (
            <Select
              {...control}
              value={layout.chapterBreak}
              disabled={busy}
              onChange={(e) => {
                patch({ chapterBreak: e.target.value as ChapterBreak });
              }}
            >
              <option value="oddPage">{t('publication.layout.chapterBreaks.oddPage')}</option>
              <option value="newPage">{t('publication.layout.chapterBreaks.newPage')}</option>
              <option value="continuous">{t('publication.layout.chapterBreaks.continuous')}</option>
            </Select>
          )}
        </Field>
      </section>

      <section className="space-y-2.5">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('publication.layout.runningSection')}
        </h3>
        {revision ? (
          <p className="text-xs text-muted-foreground">{t('publication.docx.layout')}</p>
        ) : (
          <>
            <Field label={t('publication.layout.runningHeader')}>
              {(control) => (
                <Select
                  {...control}
                  value={layout.runningHeader}
                  disabled={busy}
                  onChange={(e) => {
                    patch({ runningHeader: e.target.value as RunningHeader });
                  }}
                >
                  <option value="none">{t('publication.layout.runningHeaders.none')}</option>
                  <option value="bookAndChapter">
                    {t('publication.layout.runningHeaders.bookAndChapter')}
                  </option>
                  <option value="authorAndBook">
                    {t('publication.layout.runningHeaders.authorAndBook')}
                  </option>
                </Select>
              )}
            </Field>
            <Field label={t('publication.layout.runningFooter')}>
              {(control) => (
                <Select
                  {...control}
                  value={layout.runningFooter}
                  disabled={busy}
                  onChange={(e) => {
                    patch({ runningFooter: e.target.value as RunningFooter });
                  }}
                >
                  <option value="none">{t('publication.layout.runningFooters.none')}</option>
                  <option value="pageNumberOuter">
                    {t('publication.layout.runningFooters.pageNumberOuter')}
                  </option>
                  <option value="pageNumberCenter">
                    {t('publication.layout.runningFooters.pageNumberCenter')}
                  </option>
                  <option value="bookTitleAndPage">
                    {t('publication.layout.runningFooters.bookTitleAndPage')}
                  </option>
                </Select>
              )}
            </Field>
          </>
        )}
        <label className="flex items-center gap-2 text-xs text-foreground">
          <input
            type="checkbox"
            checked={layout.pageNumbering.enabled}
            disabled={busy}
            onChange={(e) => {
              patch({
                pageNumbering: { ...layout.pageNumbering, enabled: e.target.checked },
              });
            }}
          />
          {t('publication.layout.numberingEnabled')}
        </label>
        {!revision && layout.pageNumbering.enabled && (
          <>
            <Field label={t('publication.layout.numberStart')}>
              {(control) => (
                <Select
                  {...control}
                  value={layout.pageNumbering.startAt}
                  disabled={busy}
                  onChange={(e) => {
                    patch({
                      pageNumbering: {
                        ...layout.pageNumbering,
                        startAt: e.target.value as PageNumberStart,
                      },
                    });
                  }}
                >
                  <option value="content">{t('publication.layout.numberStarts.content')}</option>
                  <option value="firstPage">
                    {t('publication.layout.numberStarts.firstPage')}
                  </option>
                </Select>
              )}
            </Field>
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={layout.pageNumbering.suppressOnChapterFirstPage}
                disabled={busy}
                onChange={(e) => {
                  patch({
                    pageNumbering: {
                      ...layout.pageNumbering,
                      suppressOnChapterFirstPage: e.target.checked,
                    },
                  });
                }}
              />
              {t('publication.layout.suppressChapterFirst')}
            </label>
          </>
        )}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onResetPreset}>
          {t('publication.layout.resetPreset')}
        </Button>
      </section>
    </div>
  );
}
