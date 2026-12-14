import { useTranslation } from 'react-i18next';

import type { RelationshipAnchor, TimelineWarning } from '@/shared/api';

/** O porquê de cada aviso, numa frase. */
export function useCheckText() {
  const { t } = useTranslation();
  const scene = (anchor: RelationshipAnchor | undefined) => {
    const label = anchor ? anchor.label : '';
    return label === '' ? t('timeline.checks.untitled') : label;
  };
  return (warning: TimelineWarning): string => {
    const event = warning.event?.name ?? '';
    const period = warning.periodName ?? '';
    const entity = warning.entity?.name ?? '';
    const other = warning.otherEvent?.name ?? '';
    switch (warning.kind) {
      case 'endBeforeStart':
        return warning.periodId
          ? t('timeline.warning.periodEndBeforeStart', { period })
          : t('timeline.warning.endBeforeStart', { event });
      case 'outsideCalendar':
        return warning.periodId
          ? t('timeline.warning.periodOutsideCalendar', { period })
          : t('timeline.warning.outsideCalendar', { event });
      case 'twoPlacesAtOnce':
        return t('timeline.warning.twoPlacesAtOnce', { entity, event, other });
      case 'beforeBirth':
        return t('timeline.warning.beforeBirth', { entity, event });
      case 'afterDeath':
        return t('timeline.warning.afterDeath', { entity, event });
      case 'sceneOutOfOrder':
        return t('timeline.warning.sceneOutOfOrder', {
          scene: scene(warning.scenes[0]),
          other: scene(warning.scenes[1]),
        });
      case 'relationshipOutOfOrder': {
        const pair = { entity, other: warning.otherEntity?.name ?? '' };
        return warning.event
          ? t('timeline.warning.relationshipEventOutOfOrder', {
              ...pair,
              event,
              previous: other,
            })
          : t('timeline.warning.relationshipSceneOutOfOrder', {
              ...pair,
              scene: scene(warning.scenes[0]),
              previous: scene(warning.scenes[1]),
            });
      }
    }
  };
}
