/**
 * Mapa de relações simulado (FASE 3, etapa 3.5). Segue as regras visíveis do
 * núcleo: ficha central fora da lixeira, distância 1 ou 2, filtros que sempre
 * mantêm a ficha central, "até o capítulo X" pela ordem do manuscrito, e
 * mapas salvos que guardam só filtros e posições fixadas.
 */
import type {
  CommandError,
  MapEdge,
  MapNode,
  MapPin,
  MapQuery,
  RelationshipAnchor,
  RelationshipGraph,
  SavedMap,
  SavedMapSummary,
} from '@/shared/api';

const fail = (code: CommandError['code'], message: string): never => {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
};

export interface MapEntity {
  id: string;
  name: string;
  categoryId: string;
}

export interface MapRelationship {
  id: string;
  typeId: string;
  sourceId: string;
  targetId: string;
  state: string;
  intensity: number | null;
  /** Momentos na ordem do autor; `nodeId` aponta para capítulo ou cena. */
  points: { nodeId: string | null; state: string; intensity: number | null }[];
}

/** O que o mapa pede às fichas simuladas. */
export interface MapHost {
  liveEntities(): MapEntity[];
  relationships(): MapRelationship[];
  categoryExists(id: string): boolean;
  typeExists(id: string): boolean;
  /** Capítulos e cenas na ordem do manuscrito. */
  nodeAnchors(): RelationshipAnchor[];
}

interface StoredMap {
  id: string;
  name: string;
  query: MapQuery;
  pins: MapPin[];
  position: number;
  updatedAt: string;
}

export class FakeRelationshipMap {
  maps: StoredMap[] = [];
  private created = 0;
  private readonly now: string;
  private readonly host: MapHost;

  constructor(now: string, host: MapHost) {
    this.now = now;
    this.host = host;
  }

  private query(raw: MapQuery): MapQuery {
    if (raw.distance !== 1 && raw.distance !== 2) fail('VALIDATION', 'distance: must be 1 or 2');
    return {
      ...raw,
      categoryIds: [...new Set(raw.categoryIds)],
      typeIds: [...new Set(raw.typeIds)],
    };
  }

  private name(raw: string): string {
    const name = raw.trim();
    if (name === '' || Array.from(name).length > 120) fail('VALIDATION', 'name: 1 to 120');
    return name;
  }

  private live(id: string): MapEntity {
    return (
      this.host.liveEntities().find((entity) => entity.id === id) ??
      fail('NOT_FOUND', `entity \`${id}\` was not found`)
    );
  }

  private check(query: MapQuery): void {
    if (query.centerId !== null) this.live(query.centerId);
    for (const id of query.categoryIds) {
      if (!this.host.categoryExists(id)) fail('NOT_FOUND', id);
    }
    for (const id of query.typeIds) {
      if (!this.host.typeExists(id)) fail('NOT_FOUND', id);
    }
    if (query.untilNodeId !== null) {
      const anchor = this.host.nodeAnchors().find((a) => a.id === query.untilNodeId);
      if (anchor?.nodeKind !== 'chapter') fail('VALIDATION', 'untilNodeId: not a chapter');
    }
  }

  private map(id: string): StoredMap {
    return (
      this.maps.find((map) => map.id === id) ??
      fail('NOT_FOUND', `relationship map \`${id}\` was not found`)
    );
  }

  private view(map: StoredMap): SavedMap {
    const live = new Set(this.host.liveEntities().map((entity) => entity.id));
    return {
      id: map.id,
      name: map.name,
      query: structuredClone(map.query),
      pins: map.pins.filter((pin) => live.has(pin.entityId)),
      updatedAt: map.updatedAt,
    };
  }

  graph(raw: MapQuery): RelationshipGraph {
    const query = this.query(raw);
    const all = this.host.liveEntities();
    const centerId = all.some((e) => e.id === query.centerId) ? query.centerId : null;
    const entities = all.filter(
      (e) =>
        query.categoryIds.length === 0 ||
        query.categoryIds.includes(e.categoryId) ||
        e.id === centerId,
    );
    const ids = new Set(entities.map((e) => e.id));
    let edges: MapEdge[] = [];
    let notYet = 0;
    const anchors = this.host.nodeAnchors();
    const start = anchors.findIndex((a) => a.id === query.untilNodeId && a.nodeKind === 'chapter');
    const next = anchors.findIndex((a, index) => index > start && a.nodeKind === 'chapter');
    const cutoff = start < 0 ? null : next < 0 ? anchors.length - 1 : next - 1;
    for (const r of this.host.relationships()) {
      if (query.typeIds.length > 0 && !query.typeIds.includes(r.typeId)) continue;
      if (!ids.has(r.sourceId) || !ids.has(r.targetId)) continue;
      let state = r.state;
      let intensity = r.intensity;
      if (cutoff !== null) {
        const order = (nodeId: string | null) =>
          nodeId === null ? null : anchors.findIndex((a) => a.id === nodeId);
        const first = r.points[0];
        if (first && (order(first.nodeId) ?? -1) > cutoff) {
          notYet += 1;
          continue;
        }
        const shown: typeof r.points = [];
        for (const point of r.points) {
          if ((order(point.nodeId) ?? -1) > cutoff) break;
          shown.push(point);
        }
        const last = shown.at(-1);
        if (last) {
          state = last.state === '' ? state : last.state;
          intensity = last.intensity ?? intensity;
        }
      }
      edges.push({
        id: r.id,
        typeId: r.typeId,
        sourceId: r.sourceId,
        targetId: r.targetId,
        state,
        intensity,
      });
    }
    const distance = new Map<string, number>();
    if (centerId !== null) {
      distance.set(centerId, 0);
      for (let step = 1; step <= query.distance; step += 1) {
        for (const edge of edges) {
          const a = distance.get(edge.sourceId);
          const b = distance.get(edge.targetId);
          if (a === step - 1 && b === undefined) distance.set(edge.targetId, step);
          if (b === step - 1 && a === undefined) distance.set(edge.sourceId, step);
        }
      }
      edges = edges.filter((e) => distance.has(e.sourceId) && distance.has(e.targetId));
    }
    const linked = new Set(edges.flatMap((e) => [e.sourceId, e.targetId]));
    const kept =
      centerId === null
        ? entities.filter((e) => linked.has(e.id))
        : entities.filter((e) => distance.has(e.id));
    const nodes: MapNode[] = kept
      .map((e) => ({
        id: e.id,
        name: e.name,
        categoryId: e.categoryId,
        distance: centerId === null ? null : (distance.get(e.id) ?? null),
        degree: edges.filter((edge) => edge.sourceId === e.id || edge.targetId === e.id).length,
      }))
      .sort(
        (a, b) =>
          (a.distance ?? 0) - (b.distance ?? 0) ||
          a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
          a.id.localeCompare(b.id),
      );
    const chapter = start < 0 ? undefined : anchors[start];
    return {
      nodes,
      edges: edges.sort((a, b) => a.id.localeCompare(b.id)),
      centerId,
      until: chapter ? { id: chapter.id, title: chapter.label, bookTitle: chapter.group } : null,
      notYet,
      unconnected: centerId === null ? entities.length - kept.length : 0,
    };
  }

  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'relationship_graph':
        return this.graph(args.query as MapQuery);
      case 'relationship_maps_list':
        return [...this.maps]
          .sort((a, b) => a.position - b.position)
          .map((map): SavedMapSummary => ({
            id: map.id,
            name: map.name,
            position: map.position,
            updatedAt: map.updatedAt,
          }));
      case 'relationship_map_get':
        return this.view(this.map(text('id')));
      case 'relationship_map_create': {
        const name = this.name(text('name'));
        const query = this.query(args.query as MapQuery);
        this.check(query);
        const pins = (args.pins as MapPin[]).map((pin) => {
          this.live(pin.entityId);
          return { ...pin };
        });
        this.created += 1;
        const map: StoredMap = {
          id: `map-${String(this.created)}`,
          name,
          query,
          pins,
          position: this.maps.length,
          updatedAt: this.now,
        };
        this.maps.push(map);
        return this.view(map);
      }
      case 'relationship_map_update': {
        const map = this.map(text('id'));
        const name = this.name(text('name'));
        const query = this.query(args.query as MapQuery);
        this.check(query);
        map.name = name;
        map.query = query;
        return this.view(map);
      }
      case 'relationship_map_pin': {
        const map = this.map(text('id'));
        const pin = args.pin as MapPin;
        this.live(pin.entityId);
        map.pins = [...map.pins.filter((p) => p.entityId !== pin.entityId), { ...pin }];
        return this.view(map);
      }
      case 'relationship_map_unpin': {
        const map = this.map(text('id'));
        map.pins = map.pins.filter((p) => p.entityId !== text('entityId'));
        return this.view(map);
      }
      case 'relationship_map_delete':
        this.map(text('id'));
        this.maps = this.maps.filter((map) => map.id !== text('id'));
        return null;
      default:
        return undefined;
    }
  }
}
