/**
 * Quadros de enredo simulados (FASE 3, etapa 3.3): colunas, faixas por linha
 * e cartões. Segue as regras visíveis do núcleo: cartão novo no fim da casa,
 * faixa removida manda os cartões para "sem linha", coluna excluída manda os
 * cartões para o fim da mesma faixa em outra coluna.
 */
import type {
  ArcCard,
  Board,
  BoardColumn,
  BoardFields,
  BoardLane,
  BoardSummary,
  CardFields,
  CardPlace,
  CommandError,
  NewBoard,
  PlanStatus,
  PlotCard,
  PlotEntity,
  PlotScene,
  PlotTrashItem,
  ThreadCard,
  ThreadRef,
} from '@/shared/api';

import type { FakeManuscript } from './fake-manuscript';

const fail = (code: CommandError['code'], message: string): never => {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
};

const STARTERS: Record<NewBoard['starter'], string[]> = {
  blank: ['Ideias'],
  threeActs: ['Ato I', 'Ato II', 'Ato III'],
  fourParts: ['Começo', 'Desenvolvimento', 'Virada', 'Desfecho'],
  chapters: [],
};

interface StoredBoard {
  id: string;
  fields: BoardFields;
  columns: BoardColumn[];
  lanes: { id: string; threadId: string }[];
  deletedAt: string | null;
}

interface StoredCard {
  id: string;
  boardId: string;
  columnId: string;
  laneId: string | null;
  fields: CardFields;
  nodeId: string | null;
  entityIds: string[];
  threadIds: string[];
  deletedAt: string | null;
}

/** O que os quadros pedem ao resto do planejamento simulado. */
export interface BoardsHost {
  threadRef(id: string): ThreadRef | null;
  entity(id: string): PlotEntity | null;
  scene(id: string): PlotScene | null;
  sceneStatus(nodeId: string): PlanStatus | null;
  /** A cena nova nasce com a situação, as linhas e (no núcleo) as fichas do cartão. */
  planScene(nodeId: string, status: PlanStatus | null, threadIds: string[]): void;
}

export class FakeBoards {
  boards: StoredBoard[] = [];
  cards: StoredCard[] = [];
  private created = 0;
  private readonly now: string;
  private readonly manuscript: FakeManuscript;
  private readonly host: BoardsHost;

  constructor(now: string, manuscript: FakeManuscript, host: BoardsHost) {
    this.now = now;
    this.manuscript = manuscript;
    this.host = host;
  }

  private nextId(prefix: string): string {
    this.created += 1;
    return `${prefix}-${String(this.created)}`;
  }

  private liveBoards(): StoredBoard[] {
    return this.boards.filter((board) => board.deletedAt === null);
  }

  private board(id: string): StoredBoard {
    return (
      this.liveBoards().find((board) => board.id === id) ??
      fail('NOT_FOUND', `board \`${id}\` was not found`)
    );
  }

  private visibleLanes(board: StoredBoard) {
    return board.lanes.filter((lane) => this.host.threadRef(lane.threadId) !== null);
  }

  /** A faixa só vale enquanto a linha dela está fora da lixeira. */
  private laneOf(card: StoredCard): string | null {
    if (card.laneId === null) return null;
    const board = this.boards.find((candidate) => candidate.id === card.boardId);
    const lane = board?.lanes.find((candidate) => candidate.id === card.laneId);
    return lane && this.host.threadRef(lane.threadId) ? card.laneId : null;
  }

  private liveCards(boardId?: string): StoredCard[] {
    return this.cards.filter(
      (card) =>
        card.deletedAt === null &&
        (boardId === undefined || card.boardId === boardId) &&
        this.boards.some((board) => board.id === card.boardId && board.deletedAt === null),
    );
  }

  private card(id: string): StoredCard {
    return (
      this.liveCards().find((card) => card.id === id) ??
      fail('NOT_FOUND', `plot card \`${id}\` was not found`)
    );
  }

  private cell(columnId: string, laneId: string | null): StoredCard[] {
    return this.liveCards().filter(
      (card) => card.columnId === columnId && this.laneOf(card) === laneId,
    );
  }

  private cardView(card: StoredCard): PlotCard {
    const cell = this.cell(card.columnId, this.laneOf(card));
    const scene = card.nodeId === null ? null : this.host.scene(card.nodeId);
    return {
      id: card.id,
      boardId: card.boardId,
      columnId: card.columnId,
      laneId: this.laneOf(card),
      position: cell.indexOf(card),
      title: card.fields.title,
      summary: card.fields.summary,
      kind: card.fields.kind,
      status: scene ? this.host.sceneStatus(scene.id) : card.fields.status,
      scene,
      entities: card.entityIds.flatMap((id) => {
        const entity = this.host.entity(id);
        return entity ? [entity] : [];
      }),
      threads: card.threadIds.flatMap((id) => {
        const ref = this.host.threadRef(id);
        return ref ? [ref] : [];
      }),
      createdAt: this.now,
      updatedAt: this.now,
    };
  }

  private summary(board: StoredBoard): BoardSummary {
    return {
      id: board.id,
      ...board.fields,
      position: this.liveBoards().indexOf(board),
      cardCount: this.liveCards(board.id).length,
      createdAt: this.now,
      updatedAt: this.now,
    };
  }

  private view(board: StoredBoard): Board {
    const lanes: BoardLane[] = this.visibleLanes(board).flatMap((lane, position) => {
      const thread = this.host.threadRef(lane.threadId);
      return thread ? [{ id: lane.id, thread, position }] : [];
    });
    const columnOrder = board.columns.map((column) => column.id);
    const laneOrder = [null, ...lanes.map((lane) => lane.id)];
    const cards = this.liveCards(board.id)
      .map((card) => this.cardView(card))
      .sort(
        (a, b) =>
          columnOrder.indexOf(a.columnId) - columnOrder.indexOf(b.columnId) ||
          laneOrder.indexOf(a.laneId) - laneOrder.indexOf(b.laneId) ||
          a.position - b.position,
      );
    return {
      ...this.summary(board),
      columns: board.columns.map((column, position) => ({ ...column, position })),
      lanes,
      cards,
    };
  }

  private validatedBoard(fields: BoardFields): BoardFields {
    const name = fields.name.trim();
    if (name === '') fail('VALIDATION', 'name: must not be empty');
    return { name, description: fields.description.trim() };
  }

  private validatedCard(fields: CardFields): CardFields {
    const title = fields.title.trim();
    if (title === '') fail('VALIDATION', 'title: must not be empty');
    return { ...fields, title, summary: fields.summary.trim() };
  }

  private checkPlace(board: StoredBoard, columnId: string, laneId: string | null) {
    if (!board.columns.some((column) => column.id === columnId)) {
      fail('NOT_FOUND', `board column \`${columnId}\` was not found`);
    }
    if (laneId !== null && !this.visibleLanes(board).some((lane) => lane.id === laneId)) {
      fail('NOT_FOUND', `board lane \`${laneId}\` was not found`);
    }
  }

  /** Reordena a lista de cartões para que `card` fique em `index` dentro da casa. */
  private place(card: StoredCard, columnId: string, laneId: string | null, index: number) {
    const rest = this.cards.filter((other) => other !== card);
    const target = rest.filter(
      (other) =>
        other.deletedAt === null && other.columnId === columnId && this.laneOf(other) === laneId,
    );
    card.columnId = columnId;
    card.laneId = laneId;
    const before = target[Math.min(index, target.length)];
    const at = before ? rest.indexOf(before) : rest.length;
    rest.splice(at, 0, card);
    this.cards = rest;
  }

  /** O cartão como um ponto de arco o mostra (nulo se está na lixeira). */
  arcCard(id: string): ArcCard | null {
    const card = this.liveCards().find((candidate) => candidate.id === id);
    if (!card) return null;
    return {
      id: card.id,
      title: card.fields.title,
      boardId: card.boardId,
      boardName: this.board(card.boardId).fields.name,
      scene: card.nodeId === null ? null : this.host.scene(card.nodeId),
    };
  }

  searchable() {
    return this.liveCards().map((card) => ({
      id: card.id,
      title: card.fields.title,
      summary: card.fields.summary,
      boardId: card.boardId,
      boardName: this.board(card.boardId).fields.name,
      nodeId: card.nodeId,
    }));
  }

  boardsOfThread(threadId: string): ThreadCard[] {
    return this.liveCards()
      .filter((card) => {
        const board = this.board(card.boardId);
        const lane = board.lanes.find((candidate) => candidate.id === this.laneOf(card));
        return lane?.threadId === threadId || card.threadIds.includes(threadId);
      })
      .map((card) => ({
        id: card.id,
        title: card.fields.title,
        boardId: card.boardId,
        boardName: this.board(card.boardId).fields.name,
      }));
  }

  trash(): PlotTrashItem[] {
    const boards = this.boards
      .filter((board) => board.deletedAt !== null)
      .map((board): PlotTrashItem => ({
        kind: 'board',
        id: board.id,
        title: board.fields.name,
        boardName: null,
        deletedAt: board.deletedAt ?? this.now,
      }));
    const cards = this.cards
      .filter((card) => card.deletedAt !== null)
      .map((card): PlotTrashItem => ({
        kind: 'card',
        id: card.id,
        title: card.fields.title,
        boardName: this.boards.find((board) => board.id === card.boardId)?.fields.name ?? null,
        deletedAt: card.deletedAt ?? this.now,
      }));
    return [...boards, ...cards];
  }

  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'boards_list':
        return this.liveBoards().map((board) => this.summary(board));
      case 'board_get':
        return this.view(this.board(text('id')));
      case 'board_create': {
        const input = args.board as NewBoard;
        const fields = this.validatedBoard(input);
        let names = STARTERS[input.starter];
        if (input.starter === 'chapters') {
          if (input.bookId === null) fail('VALIDATION', 'bookId: is required');
          names = this.manuscript
            .outline(input.bookId ?? '')
            .nodes.filter((node) => node.kind === 'chapter')
            .map((node, index) => node.title.trim() || `Capítulo ${String(index + 1)}`);
        }
        if (names.length === 0) names = ['Ideias'];
        const board: StoredBoard = {
          id: this.nextId('quadro'),
          fields,
          columns: names.map((name, position) => ({ id: this.nextId('coluna'), name, position })),
          lanes: [],
          deletedAt: null,
        };
        this.boards.push(board);
        return this.view(board);
      }
      case 'board_update': {
        const board = this.board(text('id'));
        board.fields = this.validatedBoard(args.fields as BoardFields);
        return this.view(board);
      }
      case 'board_delete':
        this.board(text('id')).deletedAt = this.now;
        return null;
      case 'board_restore': {
        const board =
          this.boards.find((candidate) => candidate.id === text('id') && candidate.deletedAt) ??
          fail('NOT_FOUND', `trashed board \`${text('id')}\` was not found`);
        board.deletedAt = null;
        return this.view(board);
      }
      case 'board_column_add': {
        const board = this.board(text('boardId'));
        const name = text('name').trim();
        if (name === '') fail('VALIDATION', 'name: must not be empty');
        board.columns.push({ id: this.nextId('coluna'), name, position: board.columns.length });
        return this.view(board);
      }
      case 'board_column_rename': {
        const board =
          this.liveBoards().find((candidate) =>
            candidate.columns.some((column) => column.id === text('id')),
          ) ?? fail('NOT_FOUND', `board column \`${text('id')}\` was not found`);
        const name = text('name').trim();
        if (name === '') fail('VALIDATION', 'name: must not be empty');
        board.columns = board.columns.map((column) =>
          column.id === text('id') ? { ...column, name } : column,
        );
        return this.view(board);
      }
      case 'board_column_move': {
        const board =
          this.liveBoards().find((candidate) =>
            candidate.columns.some((column) => column.id === text('id')),
          ) ?? fail('NOT_FOUND', `board column \`${text('id')}\` was not found`);
        const column = board.columns.find((candidate) => candidate.id === text('id'));
        const rest = board.columns.filter((candidate) => candidate.id !== text('id'));
        if (column) rest.splice(Math.min(args.index as number, rest.length), 0, column);
        board.columns = rest;
        return this.view(board);
      }
      case 'board_column_delete': {
        const board =
          this.liveBoards().find((candidate) =>
            candidate.columns.some((column) => column.id === text('id')),
          ) ?? fail('NOT_FOUND', `board column \`${text('id')}\` was not found`);
        const moveTo = text('moveTo');
        if (moveTo === text('id')) fail('VALIDATION', 'moveTo: must be another column');
        if (!board.columns.some((column) => column.id === moveTo)) {
          fail('NOT_FOUND', `board column \`${moveTo}\` was not found`);
        }
        for (const card of this.cards.filter((other) => other.columnId === text('id'))) {
          const lane = this.laneOf(card);
          this.place(card, moveTo, lane, this.cell(moveTo, lane).length);
        }
        board.columns = board.columns.filter((column) => column.id !== text('id'));
        return this.view(board);
      }
      case 'board_lane_add': {
        const board = this.board(text('boardId'));
        if (this.host.threadRef(text('threadId')) === null) {
          fail('NOT_FOUND', `plot thread \`${text('threadId')}\` was not found`);
        }
        if (board.lanes.some((lane) => lane.threadId === text('threadId'))) {
          fail('VALIDATION', 'threadId: already has a lane on this board');
        }
        board.lanes.push({ id: this.nextId('faixa'), threadId: text('threadId') });
        return this.view(board);
      }
      case 'board_lane_move': {
        const board =
          this.liveBoards().find((candidate) =>
            candidate.lanes.some((lane) => lane.id === text('id')),
          ) ?? fail('NOT_FOUND', `board lane \`${text('id')}\` was not found`);
        const lane = board.lanes.find((candidate) => candidate.id === text('id'));
        const visible = this.visibleLanes(board).filter((candidate) => candidate !== lane);
        if (lane) visible.splice(Math.min(args.index as number, visible.length), 0, lane);
        board.lanes = [...visible, ...board.lanes.filter((other) => !visible.includes(other))];
        return this.view(board);
      }
      case 'board_lane_remove': {
        const board =
          this.liveBoards().find((candidate) =>
            candidate.lanes.some((lane) => lane.id === text('id')),
          ) ?? fail('NOT_FOUND', `board lane \`${text('id')}\` was not found`);
        for (const card of this.cards.filter((other) => other.laneId === text('id'))) {
          this.place(card, card.columnId, null, this.cell(card.columnId, null).length);
        }
        board.lanes = board.lanes.filter((lane) => lane.id !== text('id'));
        return this.view(board);
      }
      case 'plot_card_create': {
        const board = this.board(text('boardId'));
        const laneId = (args.laneId as string | null) ?? null;
        this.checkPlace(board, text('columnId'), laneId);
        const card: StoredCard = {
          id: this.nextId('cartao'),
          boardId: board.id,
          columnId: text('columnId'),
          laneId,
          fields: this.validatedCard(args.fields as CardFields),
          nodeId: null,
          entityIds: [],
          threadIds: [],
          deletedAt: null,
        };
        this.cards.push(card);
        return this.cardView(card);
      }
      case 'plot_card_get':
        return this.cardView(this.card(text('id')));
      case 'plot_card_update': {
        const card = this.card(text('id'));
        const fields = this.validatedCard(args.fields as CardFields);
        card.fields = card.nodeId === null ? fields : { ...fields, status: card.fields.status };
        return this.cardView(card);
      }
      case 'plot_card_move': {
        const card = this.card(text('id'));
        const place = args.place as CardPlace;
        const board = this.board(card.boardId);
        this.checkPlace(board, place.columnId, place.laneId);
        this.place(card, place.columnId, place.laneId, place.index);
        return this.view(board);
      }
      case 'plot_card_set_scene': {
        const card = this.card(text('id'));
        const nodeId = (args.nodeId as string | null) ?? null;
        if (nodeId !== null && this.host.scene(nodeId) === null) {
          fail('NOT_FOUND', `scene \`${nodeId}\` was not found`);
        }
        card.nodeId = nodeId;
        return this.cardView(card);
      }
      case 'plot_card_create_scene': {
        const card = this.card(text('id'));
        if (card.nodeId !== null) fail('VALIDATION', 'id: already points to a scene');
        const chapter =
          this.manuscript
            .readable()
            .find(({ node }) => node.id === text('chapterId') && node.kind === 'chapter') ??
          fail('NOT_FOUND', `chapter \`${text('chapterId')}\` was not found`);
        const scene = this.manuscript.createNode(chapter.node.bookId, {
          kind: 'scene',
          parentId: chapter.node.id,
          title: card.fields.title,
        });
        if (card.fields.summary !== '') {
          this.manuscript.updateNode(scene.id, {
            title: scene.title,
            summary: card.fields.summary,
          });
        }
        const board = this.board(card.boardId);
        const lane = board.lanes.find((candidate) => candidate.id === this.laneOf(card));
        const threads = [...new Set([...(lane ? [lane.threadId] : []), ...card.threadIds])];
        this.host.planScene(scene.id, card.fields.status, threads);
        card.nodeId = scene.id;
        return this.cardView(card);
      }
      case 'plot_card_set_entities': {
        const card = this.card(text('id'));
        const ids = [...new Set(args.entityIds as string[])];
        for (const id of ids) {
          if (this.host.entity(id) === null) fail('NOT_FOUND', `entity \`${id}\` was not found`);
        }
        card.entityIds = ids;
        return this.cardView(card);
      }
      case 'plot_card_set_threads': {
        const card = this.card(text('id'));
        const ids = [...new Set(args.threadIds as string[])];
        for (const id of ids) {
          if (this.host.threadRef(id) === null) {
            fail('NOT_FOUND', `plot thread \`${id}\` was not found`);
          }
        }
        card.threadIds = ids;
        return this.cardView(card);
      }
      case 'plot_card_delete':
        this.card(text('id')).deletedAt = this.now;
        return null;
      case 'plot_card_restore': {
        const card =
          this.cards.find((candidate) => candidate.id === text('id') && candidate.deletedAt) ??
          fail('NOT_FOUND', `trashed plot card \`${text('id')}\` was not found`);
        card.deletedAt = null;
        return this.cardView(card);
      }
      default:
        return undefined;
    }
  }
}
