import { anyContains } from '@/modules/sheets/filter';
import type { AssetSummary } from '@/shared/api';

/** Busca por nome, descrição, origem e tags. */
export function matchesQuery(asset: AssetSummary, query: string): boolean {
  return anyContains([asset.name, asset.description, asset.source, ...asset.tags], query);
}
