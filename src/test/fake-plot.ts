/**
 * Planejamento narrativo simulado (FASE 3): linhas de enredo, planejamento
 * das cenas e a lixeira das linhas. Segue as regras visíveis do núcleo: nada
 * da lixeira aparece, linhas na ordem do autor, cenas na ordem do manuscrito.
 */
import type {
  CommandError,
  PlotEntity,
  PlotThread,
  PlotTrashItem,
  ScenePlan,
  ScenePlanFields,
  ThreadFields,
  ThreadRef,
  ThreadUses,
} from '@/shared/api';

import { FakeArcs } from './fake-arcs';
import { FakeBoards } from './fake-boards';
import type { FakeManuscript } from './fake-manuscript';
import type { FakeSheets } from './fake-sheets';

const fail = (code: CommandError['code'], message: string): never => {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
};

export interface ThreadSeed {
  id: string;
  name: string;
  tone?: number;
  kind?: ThreadFields['kind'];
}

interface StoredThread {
  fields: ThreadFields;
  id: string;
  deletedAt: string | null;
}

interface StoredPlan {
  status: ScenePlanFields['status'];
  povEntityId: string | null;
  goal: string;
  conflict: string;
  outcome: string;
  threads: string[];
}

export class FakePlot {
  threads: StoredThread[] = [];
  plans = new Map<string, StoredPlan>();
  readonly boards: FakeBoards;
  readonly arcs: FakeArcs;
  private created = 0;
  private readonly now: string;
  private readonly manuscript: FakeManuscript;
  private readonly sheets: FakeSheets;

  constructor(now: string, manuscript: FakeManuscript, sheets: FakeSheets, seeds: ThreadSeed[]) {
    this.now = now;
    this.manuscript = manuscript;
    this.sheets = sheets;
    this.threads = seeds.map((seed) => ({
      id: seed.id,
      deletedAt: null,
      fields: {
        name: seed.name,
        description: '',
        kind: seed.kind ?? 'subplot',
        status: 'open',
        tone: seed.tone ?? 0,
        entityId: null,
      },
    }));
    this.boards = new FakeBoards(now, manuscript, {
      threadRef: (id) => {
        const thread = this.live().find((candidate) => candidate.id === id);
        return thread ? this.ref(thread) : null;
      },
      entity: (id) => this.entity(id),
      scene: (id) => {
        const found = this.scenes().find(({ node }) => node.id === id);
        return found
          ? {
              id: found.node.id,
              title: found.node.title,
              bookId: found.node.bookId,
              bookTitle: found.bookTitle,
            }
          : null;
      },
      sceneStatus: (nodeId) => this.plans.get(nodeId)?.status ?? null,
      planScene: (nodeId, status, threadIds) => {
        Object.assign(this.stored(nodeId), { status, threads: threadIds });
      },
    });
    this.arcs = new FakeArcs(now, {
      entity: (id) => this.entity(id),
      threadRef: (id) => {
        const thread = this.live().find((candidate) => candidate.id === id);
        return thread ? this.ref(thread) : null;
      },
      threadEntity: (id) => this.live().find((thread) => thread.id === id)?.fields.entityId ?? null,
      scene: (id) => {
        const found = this.scenes().find(({ node }) => node.id === id);
        return found
          ? {
              id: found.node.id,
              title: found.node.title,
              bookId: found.node.bookId,
              bookTitle: found.bookTitle,
            }
          : null;
      },
      card: (id) => this.boards.arcCard(id),
      event: (id) => {
        const found = this.sheets
          .searchable()
          .find((entry) => entry.summary.id === id && entry.category.builtInKey === 'event');
        return found
          ? { id: found.summary.id, name: found.summary.name, categoryId: found.summary.categoryId }
          : null;
      },
      sceneOrder: () => this.scenes().map(({ node }) => node.id),
    });
  }

  private live(): StoredThread[] {
    return this.threads.filter((thread) => thread.deletedAt === null);
  }

  private thread(id: string): StoredThread {
    return (
      this.live().find((thread) => thread.id === id) ??
      fail('NOT_FOUND', `plot thread \`${id}\` was not found`)
    );
  }

  private entity(id: string | null): PlotEntity | null {
    if (id === null) return null;
    const found = this.sheets.searchable().find((entry) => entry.summary.id === id);
    return found
      ? { id: found.summary.id, name: found.summary.name, categoryId: found.summary.categoryId }
      : null;
  }

  private scenes() {
    return this.manuscript.readable().filter(({ node }) => node.kind === 'scene');
  }

  private scene(id: string) {
    return (
      this.scenes().find(({ node }) => node.id === id) ??
      fail('NOT_FOUND', `scene \`${id}\` was not found`)
    );
  }

  private ref(stored: StoredThread): ThreadRef {
    return {
      id: stored.id,
      name: stored.fields.name,
      kind: stored.fields.kind,
      tone: stored.fields.tone,
    };
  }

  private view(stored: StoredThread): PlotThread {
    const liveScenes = new Set(this.scenes().map(({ node }) => node.id));
    const sceneCount = [...this.plans.entries()].filter(
      ([nodeId, plan]) => liveScenes.has(nodeId) && plan.threads.includes(stored.id),
    ).length;
    return {
      id: stored.id,
      ...stored.fields,
      entity: this.entity(stored.fields.entityId),
      position: this.live().indexOf(stored),
      sceneCount,
      cardCount: this.boards.boardsOfThread(stored.id).length,
      createdAt: this.now,
      updatedAt: this.now,
    };
  }

  private plan(nodeId: string): ScenePlan {
    const stored = this.plans.get(nodeId);
    const live = this.live();
    return {
      nodeId,
      status: stored?.status ?? null,
      pov: this.entity(stored?.povEntityId ?? null),
      goal: stored?.goal ?? '',
      conflict: stored?.conflict ?? '',
      outcome: stored?.outcome ?? '',
      threads: (stored?.threads ?? []).flatMap((id) => {
        const thread = live.find((candidate) => candidate.id === id);
        return thread ? [this.ref(thread)] : [];
      }),
    };
  }

  private stored(nodeId: string): StoredPlan {
    const current = this.plans.get(nodeId) ?? {
      status: null,
      povEntityId: null,
      goal: '',
      conflict: '',
      outcome: '',
      threads: [],
    };
    this.plans.set(nodeId, current);
    return current;
  }

  private validated(fields: ThreadFields): ThreadFields {
    const name = fields.name.trim();
    if (name === '') fail('VALIDATION', 'name: must not be empty');
    if (fields.tone < 0 || fields.tone > 7) fail('VALIDATION', 'tone: out of range');
    return { ...fields, name, description: fields.description.trim() };
  }

  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'plot_threads_list':
        return this.live().map((thread) => this.view(thread));
      case 'plot_thread_create': {
        this.created += 1;
        const stored: StoredThread = {
          id: `linha-${String(this.created)}`,
          deletedAt: null,
          fields: this.validated(args.fields as ThreadFields),
        };
        this.threads.push(stored);
        return this.view(stored);
      }
      case 'plot_thread_update': {
        const stored = this.thread(text('id'));
        stored.fields = this.validated(args.fields as ThreadFields);
        return this.view(stored);
      }
      case 'plot_thread_move': {
        const stored = this.thread(text('id'));
        const live = this.live().filter((thread) => thread !== stored);
        live.splice(Math.min(args.index as number, live.length), 0, stored);
        const trashed = this.threads.filter((thread) => thread.deletedAt !== null);
        this.threads = [...live, ...trashed];
        return this.live().map((thread) => this.view(thread));
      }
      case 'plot_thread_delete':
        this.thread(text('id')).deletedAt = this.now;
        return null;
      case 'plot_thread_restore': {
        const stored =
          this.threads.find((thread) => thread.id === text('id') && thread.deletedAt !== null) ??
          fail('NOT_FOUND', `trashed plot thread \`${text('id')}\` was not found`);
        stored.deletedAt = null;
        return null;
      }
      case 'plot_thread_purge':
        this.threads = this.threads.filter((thread) => thread.id !== text('id'));
        for (const plan of this.plans.values()) {
          plan.threads = plan.threads.filter((id) => id !== text('id'));
        }
        return null;
      case 'plot_thread_uses': {
        this.thread(text('id'));
        return {
          scenes: this.scenes()
            .filter(({ node }) => this.plans.get(node.id)?.threads.includes(text('id')))
            .map(({ node, bookTitle }) => ({
              id: node.id,
              title: node.title,
              bookId: node.bookId,
              bookTitle,
            })),
          cards: this.boards.boardsOfThread(text('id')),
          arcs: this.arcs.threadArcs(text('id')),
        } satisfies ThreadUses;
      }
      case 'plot_trash':
        return [
          ...this.threads
            .filter((thread) => thread.deletedAt !== null)
            .map((thread): PlotTrashItem => ({
              kind: 'thread',
              id: thread.id,
              title: thread.fields.name,
              boardName: null,
              deletedAt: thread.deletedAt ?? this.now,
            })),
          ...this.boards.trash(),
          ...this.arcs.trash(),
        ];
      case 'scene_plan_get':
        this.scene(text('nodeId'));
        return this.plan(text('nodeId'));
      case 'scene_plan_set': {
        this.scene(text('nodeId'));
        const fields = args.fields as ScenePlanFields;
        if (fields.povEntityId !== null && this.entity(fields.povEntityId) === null) {
          fail('NOT_FOUND', `entity \`${fields.povEntityId}\` was not found`);
        }
        Object.assign(this.stored(text('nodeId')), {
          ...fields,
          goal: fields.goal.trim(),
          conflict: fields.conflict.trim(),
          outcome: fields.outcome.trim(),
        });
        return this.plan(text('nodeId'));
      }
      case 'scene_plan_set_threads': {
        this.scene(text('nodeId'));
        const ids = args.threadIds as string[];
        for (const id of ids) this.thread(id);
        this.stored(text('nodeId')).threads = [...new Set(ids)];
        return this.plan(text('nodeId'));
      }
      case 'book_scene_plans': {
        this.manuscript.outline(text('bookId'));
        return this.scenes()
          .filter(({ node }) => node.bookId === text('bookId') && this.plans.has(node.id))
          .map(({ node }) => this.plan(node.id));
      }
      default:
        return command.startsWith('arc') || command === 'entity_arcs'
          ? this.arcs.handle(command, args)
          : this.boards.handle(command, args);
    }
  }
}
