import type {
  EditorialElement,
  EditorialElementKind,
  EditorialTexts,
  PublicationEdition,
  PublicationEditionInput,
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

export function templatePreset(template: PublicationTemplate): {
  sceneTitles: boolean;
  opening: EditorialElement[];
  closing: EditorialElement[];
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
    opening: edition.opening.map((item) => ({ ...item })),
    closing: edition.closing.map((item) => ({ ...item })),
    texts: { ...edition.texts },
  };
}
