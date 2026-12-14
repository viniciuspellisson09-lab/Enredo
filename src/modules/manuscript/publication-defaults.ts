import type {
  EditorialElement,
  EditorialElementKind,
  EditorialTexts,
  PublicationEdition,
  PublicationEditionInput,
  PublicationLayout,
  PublicationTemplate,
} from '@/shared/api';

export type TextElementKind = keyof EditorialTexts;

export const TEXT_ELEMENT_KINDS: ReadonlySet<EditorialElementKind> = new Set<EditorialElementKind>([
  'credits',
  'dedication',
  'epigraph',
  'preface',
  'acknowledgments',
  'biography',
]);

export function isTextElement(kind: EditorialElementKind): kind is TextElementKind {
  return TEXT_ELEMENT_KINDS.has(kind);
}

export function defaultLayout(template: PublicationTemplate): PublicationLayout {
  if (template === 'critique') {
    return {
      pageSize: 'a4',
      customWidthMm: 210,
      customHeightMm: 297,
      margins: {
        innerMm: 25,
        outerMm: 25,
        topMm: 25,
        bottomMm: 25,
      },
      fontFamily: 'ibmPlexSans',
      fontSizePt: 12,
      lineHeight: 1.8,
      firstLineIndentMm: 0,
      paragraphSpacingPt: 8,
      alignment: 'left',
      chapterStyle: 'minimal',
      chapterBreak: 'newPage',
      runningHeader: 'authorAndBook',
      runningFooter: 'pageNumberCenter',
      pageNumbering: {
        enabled: true,
        startAt: 'firstPage',
        suppressOnChapterFirstPage: false,
      },
    };
  }
  return {
    pageSize: 'a5',
    customWidthMm: 148,
    customHeightMm: 210,
    margins: {
      innerMm: 22,
      outerMm: 16,
      topMm: 18,
      bottomMm: 20,
    },
    fontFamily: 'literata',
    fontSizePt: 11,
    lineHeight: 1.45,
    firstLineIndentMm: 6,
    paragraphSpacingPt: 0,
    alignment: 'justify',
    chapterStyle: 'classic',
    chapterBreak: 'oddPage',
    runningHeader: 'bookAndChapter',
    runningFooter: 'pageNumberOuter',
    pageNumbering: {
      enabled: true,
      startAt: 'content',
      suppressOnChapterFirstPage: true,
    },
  };
}

export function templatePreset(template: PublicationTemplate): {
  sceneTitles: boolean;
  opening: EditorialElement[];
  closing: EditorialElement[];
  layout: PublicationLayout;
} {
  const closing: EditorialElement[] = [
    { kind: 'acknowledgments', enabled: false },
    { kind: 'biography', enabled: false },
  ];
  if (template === 'critique') {
    return {
      sceneTitles: true,
      opening: [
        { kind: 'titlePage', enabled: true },
        { kind: 'toc', enabled: true },
        { kind: 'credits', enabled: false },
        { kind: 'dedication', enabled: false },
        { kind: 'epigraph', enabled: false },
        { kind: 'preface', enabled: false },
      ],
      closing,
      layout: defaultLayout('critique'),
    };
  }
  return {
    sceneTitles: false,
    opening: [
      { kind: 'titlePage', enabled: true },
      { kind: 'credits', enabled: false },
      { kind: 'dedication', enabled: false },
      { kind: 'epigraph', enabled: false },
      { kind: 'preface', enabled: false },
      { kind: 'toc', enabled: false },
    ],
    closing,
    layout: defaultLayout('novel'),
  };
}

export function defaultEditionInput(
  template: PublicationTemplate = 'novel',
): PublicationEditionInput {
  const preset = templatePreset(template);
  return {
    template,
    author: '',
    sceneTitles: preset.sceneTitles,
    coverAssetId: null,
    cover: null,
    opening: preset.opening,
    closing: preset.closing,
    texts: {
      credits: '',
      dedication: '',
      epigraph: '',
      preface: '',
      acknowledgments: '',
      biography: '',
    },
    layout: preset.layout,
  };
}

export function defaultEdition(bookId: string): PublicationEdition {
  return {
    bookId,
    schemaVersion: 1,
    ...defaultEditionInput('novel'),
  };
}

export function toEditionInput(edition: PublicationEdition): PublicationEditionInput {
  return {
    template: edition.template,
    author: edition.author,
    sceneTitles: edition.sceneTitles,
    coverAssetId: edition.coverAssetId,
    cover: edition.cover,
    opening: edition.opening.map((item) => ({ ...item })),
    closing: edition.closing.map((item) => ({ ...item })),
    texts: { ...edition.texts },
    layout: {
      ...edition.layout,
      margins: { ...edition.layout.margins },
      pageNumbering: { ...edition.layout.pageNumbering },
    },
  };
}
