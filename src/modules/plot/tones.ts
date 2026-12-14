import { useTranslation } from 'react-i18next';

/** Os oito tons das linhas, como classes inteiras (o Tailwind só vê texto literal). */
const TONE_BG = [
  'bg-tone-0',
  'bg-tone-1',
  'bg-tone-2',
  'bg-tone-3',
  'bg-tone-4',
  'bg-tone-5',
  'bg-tone-6',
  'bg-tone-7',
] as const;

export const TONES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export function toneClass(tone: number): string {
  return TONE_BG[tone] ?? TONE_BG[0];
}

/** Nome de um tom, para a lista de escolha. */
export function useToneName() {
  const { t } = useTranslation();
  return (tone: number) => t(`plot.tones.t${String(tone)}` as 'plot.tones.t0');
}
