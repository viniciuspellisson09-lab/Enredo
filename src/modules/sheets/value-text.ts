import { useTranslation } from 'react-i18next';

import { plainText } from '@/modules/writing';
import { formatDate } from '@/modules/timeline/dates';
import type { Calendar, EntitySummary, TemplateField } from '@/shared/api';

import { choiceLabel, formatNumber, isDateParts } from './values';

/** Texto curto de um valor, para o histórico e para valores fora do modelo. */
export function useValueText(calendars: Calendar[] = []) {
  const { t } = useTranslation();
  return (
    field: Pick<TemplateField, 'fieldType' | 'options'> | null,
    value: unknown,
    entities: EntitySummary[],
  ): string => {
    if (value === null || value === undefined) return t('sheets.empty');
    if (Array.isArray(value)) {
      if (field?.fieldType === 'multiChoice') {
        return value.map((id) => choiceLabel(field.options, id) ?? String(id)).join(', ');
      }
      return value.map(String).join(', ');
    }
    if (typeof value === 'boolean') return value ? t('sheets.yes') : t('sheets.no');
    if (typeof value === 'number') return formatNumber(value);
    if (isDateParts(value)) {
      if (calendars.length > 0) return formatDate(value, calendars);
      if (
        value.day !== undefined &&
        value.day !== null &&
        value.month !== undefined &&
        value.month !== null
      ) {
        return t('sheets.date.full', { day: value.day, month: value.month, year: value.year });
      }
      if (value.month !== undefined && value.month !== null) {
        return t('sheets.date.monthYear', { month: value.month, year: value.year });
      }
      return t('sheets.date.year_only', { year: value.year });
    }
    if (typeof value === 'object') return plainText(value);
    if (typeof value === 'string') {
      if (field?.fieldType === 'choice') return choiceLabel(field.options, value) ?? value;
      if (field?.fieldType === 'entityRef') {
        return entities.find((entity) => entity.id === value)?.name ?? t('sheets.missingRef');
      }
      return value;
    }
    return '';
  };
}
