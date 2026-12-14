/**
 * Arcos simulados (FASE 3, etapa 3.4): arcos de uma ficha ou de uma linha e
 * os pontos deles. Segue as regras visíveis do núcleo: os pontos marcados por
 * uma cena (direto ou pelo cartão) seguem a ordem do livro entre os lugares
 * deles; os outros ficam onde o autor pôs. Marca na lixeira esconde o ponto.
 */
import type {
  ArcCard,
  ArcFields,
  ArcPoint,
  ArcPointFields,
  ArcRef,
  ArcSummary,
  CommandError,
  PlotArc,
  PlotEntity,
  PlotScene,
  PlotTrashItem,
  ThreadRef,
} from '@/shared/api';

const fail = (code: CommandError['code'], message: string): never => {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
};

/** O que os arcos pedem ao resto do planejamento simulado. */
export interface ArcsHost {
  entity(id: string): PlotEntity | null;
  threadRef(id: string): ThreadRef | null;
  /** A ficha ligada à linha (para "Arcos" na ficha). */
  threadEntity(id: string): string | null;
  scene(id: string): PlotScene | null;
  card(id: string): ArcCard | null;
  event(id: string): PlotEntity | null;
  /** Cenas fora da lixeira, na ordem do manuscrito. */
  sceneOrder(): string[];
}

interface StoredArc {
  id: string;
  fields: ArcFields;
  deletedAt: string | null;
}

interface StoredPoint {
  id: string;
  arcId: string;
  fields: ArcPointFields;
}

export class FakeArcs {
  arcs: StoredArc[] = [];
  points: StoredPoint[] = [];
  private created = 0;
  private readonly now: string;
  private readonly host: ArcsHost;

  constructor(now: string, host: ArcsHost) {
    this.now = now;
    this.host = host;
  }

  private nextId(prefix: string): string {
    this.created += 1;
    return `${prefix}-${String(this.created)}`;
  }

  private subjectShown(arc: StoredArc): boolean {
    const { entityId, threadId } = arc.fields;
    if (entityId !== null) return this.host.entity(entityId) !== null;
    if (threadId !== null) return this.host.threadRef(threadId) !== null;
    return true;
  }

  private live(): StoredArc[] {
    return this.arcs.filter((arc) => arc.deletedAt === null && this.subjectShown(arc));
  }

  private arc(id: string): StoredArc {
    return (
      this.live().find((arc) => arc.id === id) ?? fail('NOT_FOUND', `arc \`${id}\` was not found`)
    );
  }

  private view(stored: StoredPoint): ArcPoint | null {
    const { mark } = stored.fields;
    const scene = mark?.kind === 'scene' ? this.host.scene(mark.id) : null;
    const card = mark?.kind === 'card' ? this.host.card(mark.id) : null;
    const event = mark?.kind === 'event' ? this.host.event(mark.id) : null;
    if (mark && scene === null && card === null && event === null) return null;
    return {
      id: stored.id,
      state: stored.fields.state,
      tension: stored.fields.tension,
      note: stored.fields.note,
      scene,
      card,
      event,
      inBookOrder: (scene ?? card?.scene ?? null) !== null,
      createdAt: this.now,
      updatedAt: this.now,
    };
  }

  /** Pontos à vista, na ordem do autor (antes da ordem do livro). */
  private shown(arcId: string): { stored: StoredPoint; point: ArcPoint }[] {
    return this.points
      .filter((stored) => stored.arcId === arcId)
      .flatMap((stored) => {
        const point = this.view(stored);
        return point ? [{ stored, point }] : [];
      });
  }

  private ordered(arcId: string): { stored: StoredPoint; point: ArcPoint }[] {
    const shown = this.shown(arcId);
    const order = this.host.sceneOrder();
    const bookIndex = ({ point }: { point: ArcPoint }) => {
      const scene = point.scene ?? point.card?.scene ?? null;
      const index = scene ? order.indexOf(scene.id) : -1;
      return index < 0 ? null : index;
    };
    const slots = shown.flatMap((item, slot) => (bookIndex(item) === null ? [] : [slot]));
    const sorted = slots
      .map((slot) => shown[slot])
      .filter((item) => item !== undefined)
      .sort((a, b) => (bookIndex(a) ?? 0) - (bookIndex(b) ?? 0));
    const result = [...shown];
    slots.forEach((slot, index) => {
      const item = sorted[index];
      if (item) result[slot] = item;
    });
    return result;
  }

  private summary(arc: StoredArc): ArcSummary {
    return {
      id: arc.id,
      name: arc.fields.name,
      description: arc.fields.description,
      entity: arc.fields.entityId === null ? null : this.host.entity(arc.fields.entityId),
      thread: arc.fields.threadId === null ? null : this.host.threadRef(arc.fields.threadId),
      position: this.live().indexOf(arc),
      pointCount: this.shown(arc.id).length,
      createdAt: this.now,
      updatedAt: this.now,
    };
  }

  private full(arc: StoredArc): PlotArc {
    return { ...this.summary(arc), points: this.ordered(arc.id).map(({ point }) => point) };
  }

  private validated(fields: ArcFields): ArcFields {
    const name = fields.name.trim();
    if (name === '') fail('VALIDATION', 'name: must not be empty');
    if ((fields.entityId === null) === (fields.threadId === null)) {
      fail('VALIDATION', 'subject: an arc follows one sheet or one plot thread');
    }
    if (fields.entityId !== null && this.host.entity(fields.entityId) === null) {
      fail('NOT_FOUND', `entity \`${fields.entityId}\` was not found`);
    }
    if (fields.threadId !== null && this.host.threadRef(fields.threadId) === null) {
      fail('NOT_FOUND', `plot thread \`${fields.threadId}\` was not found`);
    }
    return { ...fields, name, description: fields.description.trim() };
  }

  private validPoint(fields: ArcPointFields): ArcPointFields {
    if (fields.tension < 1 || fields.tension > 5) fail('VALIDATION', 'tension: from 1 to 5');
    const { mark } = fields;
    if (mark) {
      const found =
        mark.kind === 'scene'
          ? this.host.scene(mark.id)
          : mark.kind === 'card'
            ? this.host.card(mark.id)
            : this.host.event(mark.id);
      if (found === null) fail('NOT_FOUND', `${mark.kind} \`${mark.id}\` was not found`);
    }
    return { ...fields, state: fields.state.trim(), note: fields.note.trim() };
  }

  private point(id: string): StoredPoint {
    const stored =
      this.points.find((candidate) => candidate.id === id) ??
      fail('NOT_FOUND', `arc point \`${id}\` was not found`);
    this.arc(stored.arcId);
    if (this.view(stored) === null) fail('NOT_FOUND', `arc point \`${id}\` was not found`);
    return stored;
  }

  /** Grava a ordem que o autor vê; os pontos escondidos vão para o fim. */
  private save(arcId: string, order: StoredPoint[]): void {
    const hidden = this.points.filter(
      (stored) => stored.arcId === arcId && !order.includes(stored),
    );
    const others = this.points.filter((stored) => stored.arcId !== arcId);
    this.points = [...others, ...order, ...hidden];
  }

  threadArcs(threadId: string): ArcRef[] {
    return this.live()
      .filter((arc) => arc.fields.threadId === threadId)
      .map((arc) => ({ id: arc.id, name: arc.fields.name }));
  }

  trash(): PlotTrashItem[] {
    return this.arcs
      .filter((arc) => arc.deletedAt !== null)
      .map((arc) => ({
        kind: 'arc',
        id: arc.id,
        title: arc.fields.name,
        boardName: null,
        deletedAt: arc.deletedAt ?? this.now,
      }));
  }

  /** Devolve `undefined` quando o comando não é dos arcos. */
  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'arcs_list':
        return this.live().map((arc) => this.summary(arc));
      case 'arc_get':
        return this.full(this.arc(text('id')));
      case 'arc_create': {
        const stored: StoredArc = {
          id: this.nextId('arco'),
          fields: this.validated(args.fields as ArcFields),
          deletedAt: null,
        };
        this.arcs.push(stored);
        return this.full(stored);
      }
      case 'arc_update': {
        const stored = this.arc(text('id'));
        stored.fields = this.validated(args.fields as ArcFields);
        return this.full(stored);
      }
      case 'arc_move': {
        const stored = this.arc(text('id'));
        const live = this.live().filter((arc) => arc !== stored);
        live.splice(Math.min(args.index as number, live.length), 0, stored);
        this.arcs = [...live, ...this.arcs.filter((arc) => !live.includes(arc))];
        return this.live().map((arc) => this.summary(arc));
      }
      case 'arc_delete':
        this.arc(text('id')).deletedAt = this.now;
        return null;
      case 'arc_restore': {
        const stored =
          this.arcs.find((arc) => arc.id === text('id') && arc.deletedAt !== null) ??
          fail('NOT_FOUND', `trashed arc \`${text('id')}\` was not found`);
        stored.deletedAt = null;
        this.arcs = [...this.arcs.filter((arc) => arc !== stored), stored];
        return this.full(stored);
      }
      case 'arc_purge':
        this.arcs = this.arcs.filter((arc) => arc.id !== text('id'));
        this.points = this.points.filter((point) => point.arcId !== text('id'));
        return null;
      case 'arc_point_add': {
        const arc = this.arc(text('arcId'));
        const order = this.shown(arc.id).map(({ stored }) => stored);
        if (order.length >= 200) fail('VALIDATION', 'points: at most 200 per arc');
        const stored: StoredPoint = {
          id: this.nextId('ponto'),
          arcId: arc.id,
          fields: this.validPoint(args.fields as ArcPointFields),
        };
        const index = args.index as number | null;
        const shown = this.ordered(arc.id).map((item) => item.stored);
        shown.splice(index === null ? shown.length : Math.min(index, shown.length), 0, stored);
        this.save(arc.id, shown);
        return this.full(arc);
      }
      case 'arc_point_update': {
        const stored = this.point(text('id'));
        stored.fields = this.validPoint(args.fields as ArcPointFields);
        return this.full(this.arc(stored.arcId));
      }
      case 'arc_point_move': {
        const stored = this.point(text('id'));
        const shown = this.ordered(stored.arcId)
          .map((item) => item.stored)
          .filter((candidate) => candidate !== stored);
        shown.splice(Math.min(args.index as number, shown.length), 0, stored);
        this.save(stored.arcId, shown);
        return this.full(this.arc(stored.arcId));
      }
      case 'arc_point_delete': {
        const stored = this.point(text('id'));
        this.points = this.points.filter((candidate) => candidate !== stored);
        return this.full(this.arc(stored.arcId));
      }
      case 'entity_arcs':
        return this.live()
          .filter(
            (arc) =>
              arc.fields.entityId === text('entityId') ||
              (arc.fields.threadId !== null &&
                this.host.threadEntity(arc.fields.threadId) === text('entityId')),
          )
          .map((arc) => this.summary(arc));
      default:
        return undefined;
    }
  }
}
