import type {
  CoverCrop,
  CoverSpec,
  PublicationEditionInput,
  PublicationLayout,
} from '@/shared/api';

export function trimSize(layout: PublicationLayout): [number, number] {
  switch (layout.pageSize) {
    case 'a5':
      return [148, 210];
    case 'a4':
      return [210, 297];
    case 'trade14x21':
      return [140, 210];
    case 'trade16x23':
      return [160, 230];
    case 'custom':
      return [layout.customWidthMm, layout.customHeightMm];
  }
}

export function original(assetId: string): CoverCrop {
  return { assetId, zoom: 1, x: 50, y: 50, dim: 0 };
}

export function initialCover(title: string, edition: PublicationEditionInput): CoverSpec {
  const [width, height] = trimSize(edition.layout);
  return {
    width,
    height,
    measures: null,
    front: {
      background: '#163742',
      ink: '#faeac4',
      crop: edition.coverAssetId ? original(edition.coverAssetId) : null,
      labels: [
        { text: title, points: 32, top: 27, centered: true, bold: true },
        { text: edition.author, points: 14, top: 81, centered: true, bold: false },
      ],
    },
    back: {
      background: '#234b54',
      ink: '#faeac4',
      crop: null,
      labels: [{ text: '', points: 13, top: 20, centered: false, bold: false }],
    },
  };
}
